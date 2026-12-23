/**
 * 合并篇三起事故案例：M1 / M2 / M3，以及各篇章共用的种子构造工具。
 * 回滚 / 重置 / 强制推送篇分别位于 cases-revert.ts / cases-reset.ts / cases-force.ts。
 */
import {
  cloneState,
  emptySession,
  type CommandResult,
  type Commit,
  type CommitTone,
  type ConflictSpec,
  type EngineHooks,
  type FileMap,
  type GitState,
} from '../sim/model';
import { resolveConflict, runCommand, type ConflictChoice, type ResolveOutcome } from '../sim/engine';
import {
  branchHead,
  containsConflictMarkers,
  headSha,
  isAncestor,
  localBranchRef,
  sameTree,
  trackingRef,
  treeOf,
} from '../sim/revisions';
import type { CaseDefinition, CaseId, DecisionOption, GoalResult } from './types';

/* -------------------------------------------------------------------------- */
/* 种子构造工具                                                                */
/* -------------------------------------------------------------------------- */

const SEED_AUTHOR = 'GitAtlas 演练组';
const O = 'origin';

export function lines(...items: string[]): string {
  return `${items.join('\n')}\n`;
}

export function seedCommit(input: {
  sha: string;
  message: string;
  parents: string[];
  tree: FileMap;
  lane: number;
  date: string;
  tone?: CommitTone;
}): Commit {
  return {
    sha: input.sha,
    message: input.message,
    parents: input.parents,
    tree: input.tree,
    lane: input.lane,
    author: SEED_AUTHOR,
    date: input.date,
    tone: input.tone ?? 'normal',
  };
}

function buildInitialState(input: {
  caseId: CaseId;
  commits: Commit[];
  headBranch: string;
  remoteHeads: Record<string, string>;
  reflog: { sha: string; message: string }[];
  origHead: string | null;
}): GitState {
  const commits: Record<string, Commit> = {};
  const refs: Record<string, string> = {};
  const remoteRefs: Record<string, string> = {};
  for (const commit of input.commits) {
    commits[commit.sha] = commit;
    if (commit.lane === 0 || !(commit.sha in refs)) refs[localBranchRef(input.headBranch)] = commit.sha;
  }
  // 分支引用由调用方给出的 headBranch 与 feature 分支决定；先清空再显式写入
  for (const key of Object.keys(refs)) delete refs[key];
  const headCommit = input.commits.find((c) => c.sha === input.reflog[0]?.sha) ?? input.commits[input.commits.length - 1];
  const branchSha = input.reflog[0]?.sha ?? headCommit.sha;
  refs[localBranchRef(input.headBranch)] = branchSha;
  for (const [name, sha] of Object.entries(input.remoteHeads)) {
    remoteRefs[localBranchRef(name)] = sha;
    refs[trackingRef(O, name)] = sha;
  }
  const featureCommit = input.commits[input.commits.length - 1];
  // 功能分支的指向在调用后通过 refsOverride 显式覆盖更清晰
  void featureCommit;
  const state: GitState = {
    caseId: input.caseId,
    commits,
    commitOrder: input.commits.map((c) => c.sha),
    refs,
    remoteRefs,
    head: { type: 'branch', ref: localBranchRef(input.headBranch) },
    stage: { ...commits[branchSha].tree },
    working: { ...commits[branchSha].tree },
    merge: null,
    origHead: input.origHead,
    reflog: input.reflog,
    session: emptySession(),
  };
  return state;
}

/**
 * 通用种子仓库构造：显式指定工作分支、本地分支、远端分支、跟踪引用与 reflog。
 * 适合回滚 / 重置 / 强制推送等需要非 main 工作分支或「远端已更新、跟踪引用过期」的案例。
 * @param input 种子配置
 * @returns 可克隆的初始 GitState
 */
export function buildScenarioState(input: {
  caseId: CaseId;
  commits: Commit[];
  headBranch: string;
  /** 本地分支名 -> SHA（未给出的 headBranch 会在下面补上） */
  branches?: Record<string, string>;
  /** 远端仓库分支名 -> SHA（默认同时把本地跟踪引用指向同一提交） */
  remote?: Record<string, string>;
  /** 覆盖远端跟踪引用（模拟本地尚未 fetch、跟踪引用过期） */
  tracking?: Record<string, string>;
  origHead: string | null;
  reflog: { sha: string; message: string }[];
}): GitState {
  const commits: Record<string, Commit> = {};
  const refs: Record<string, string> = {};
  const remoteRefs: Record<string, string> = {};
  for (const commit of input.commits) commits[commit.sha] = commit;
  for (const [name, sha] of Object.entries(input.branches ?? {})) {
    refs[localBranchRef(name)] = sha;
  }
  if (!refs[localBranchRef(input.headBranch)]) {
    const fallback = input.reflog[0]?.sha ?? input.commits[input.commits.length - 1]?.sha;
    if (!fallback) throw new Error(`案例 ${input.caseId} 缺少工作分支 ${input.headBranch} 指向的提交`);
    refs[localBranchRef(input.headBranch)] = fallback;
  }
  for (const [name, sha] of Object.entries(input.remote ?? {})) {
    remoteRefs[localBranchRef(name)] = sha;
    refs[trackingRef(O, name)] = sha;
  }
  for (const [name, sha] of Object.entries(input.tracking ?? {})) {
    refs[trackingRef(O, name)] = sha;
  }
  const head = refs[localBranchRef(input.headBranch)];
  const headTree = commits[head].tree;
  return {
    caseId: input.caseId,
    commits,
    commitOrder: input.commits.map((c) => c.sha),
    refs,
    remoteRefs,
    head: { type: 'branch', ref: localBranchRef(input.headBranch) },
    stage: { ...headTree },
    working: { ...headTree },
    merge: null,
    origHead: input.origHead,
    reflog: input.reflog,
    session: emptySession(),
  };
}

/* ========================================================================== */
/* M1 · 坏合并已提交，发布前撤回                                               */
/* ========================================================================== */

const M1_BASE = 'a1b2c3d';
const M1_MAIN = 'b7c2e10';
const M1_F1 = 'd4e8a21';
const M1_F2 = 'f2c9b03';
const M1_BAD_MERGE = 'c4f1e2a';
const M1_FEATURE = 'feature/gift-card';

const m1Readme = lines('# 结算台', '', 'GitAtlas 演练仓库：满减券与礼品卡。');

const m1CheckoutBase = lines(
  'export function calculateTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '  return subtotal;',
  '}',
);

const m1Coupon = lines('export function couponDiscount(subtotal) {', '  return subtotal >= 200 ? 30 : 0;', '}');

const m1GiftCard = lines(
  'export function giftCardDiscount(items) {',
  '  const hasGiftCard = items.some((item) => item.payWithGiftCard);',
  '  return hasGiftCard ? 50 : 0;',
  '}',
);

const m1CheckoutCoupon = lines(
  "import { couponDiscount } from './coupon.js';",
  '',
  'export function calculateTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '  const coupon = couponDiscount(subtotal);',
  '  return subtotal - coupon;',
  '}',
);

const m1CheckoutGift = lines(
  "import { giftCardDiscount } from './gift-card.js';",
  '',
  'export function calculateTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '  const giftCard = giftCardDiscount(items);',
  '  return subtotal - giftCard;',
  '}',
);

const m1CheckoutBad = lines(
  "import { couponDiscount } from './coupon.js';",
  '',
  'export function calculateTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '<<<<<<< HEAD',
  '  const coupon = couponDiscount(subtotal);',
  '  return subtotal - coupon;',
  '=======',
  '  const giftCard = giftCardDiscount(items);',
  '  return subtotal - giftCard;',
  '>>>>>>> feature/gift-card',
  '}',
);

const m1CheckoutMerged = lines(
  "import { couponDiscount } from './coupon.js';",
  "import { giftCardDiscount } from './gift-card.js';",
  '',
  'export function calculateTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '  const coupon = couponDiscount(subtotal);',
  '  const giftCard = giftCardDiscount(items);',
  '  return Math.max(0, subtotal - coupon - giftCard);',
  '}',
);

const M1_T0: FileMap = { 'README.md': m1Readme, 'src/checkout.js': m1CheckoutBase };
const M1_TMAIN: FileMap = { 'README.md': m1Readme, 'src/checkout.js': m1CheckoutCoupon, 'src/coupon.js': m1Coupon };
const M1_TF1: FileMap = { 'README.md': m1Readme, 'src/checkout.js': m1CheckoutBase, 'src/gift-card.js': m1GiftCard };
const M1_TF2: FileMap = { 'README.md': m1Readme, 'src/checkout.js': m1CheckoutGift, 'src/gift-card.js': m1GiftCard };
const M1_TBAD: FileMap = {
  'README.md': m1Readme,
  'src/checkout.js': m1CheckoutBad,
  'src/coupon.js': m1Coupon,
  'src/gift-card.js': m1GiftCard,
};

function m1HasBothFeatures(tree: FileMap): boolean {
  const checkout = tree['src/checkout.js'] ?? '';
  return (
    checkout.includes("import { couponDiscount } from './coupon.js';") &&
    checkout.includes("import { giftCardDiscount } from './gift-card.js';") &&
    checkout.includes('subtotal - coupon - giftCard') &&
    Boolean(tree['src/coupon.js']) &&
    Boolean(tree['src/gift-card.js']) &&
    containsConflictMarkers(tree).length === 0
  );
}

const m1MergedCommit = seedCommit({
  sha: M1_BAD_MERGE,
  message: "Merge branch 'feature/gift-card' into main",
  parents: [M1_MAIN, M1_F2],
  tree: M1_TBAD,
  lane: 0,
  date: '2026-12-20 17:42',
  tone: 'danger',
});

function createM1InitialState(): GitState {
  const commits: Commit[] = [
    seedCommit({ sha: M1_BASE, message: 'chore: 初始化结算台', parents: [], tree: M1_T0, lane: 0, date: '2026-12-18 09:12' }),
    seedCommit({ sha: M1_MAIN, message: 'feat: 订单满 200 减 30', parents: [M1_BASE], tree: M1_TMAIN, lane: 0, date: '2026-12-19 14:20' }),
    seedCommit({
      sha: M1_F1,
      message: 'feat: 新增礼品卡抵扣模块',
      parents: [M1_BASE],
      tree: M1_TF1,
      lane: 1,
      date: '2026-12-19 10:05',
      tone: 'feature',
    }),
    seedCommit({
      sha: M1_F2,
      message: 'feat: 结算台接入礼品卡抵扣',
      parents: [M1_F1],
      tree: M1_TF2,
      lane: 1,
      date: '2026-12-19 10:31',
      tone: 'feature',
    }),
    m1MergedCommit,
  ];
  const state = buildInitialState({
    caseId: 'm1',
    commits,
    headBranch: 'main',
    remoteHeads: { main: M1_MAIN },
    origHead: M1_MAIN,
    reflog: [
      { sha: M1_BAD_MERGE, message: "commit (merge): Merge branch 'feature/gift-card' into main" },
      { sha: M1_MAIN, message: 'commit: feat: 订单满 200 减 30' },
      { sha: M1_BASE, message: 'commit (initial): chore: 初始化结算台' },
    ],
  });
  state.refs[localBranchRef(M1_FEATURE)] = M1_F2;
  return state;
}

const m1ResolveSpec: ConflictSpec = {
  path: 'src/checkout.js',
  merged: m1CheckoutMerged,
  mergedLabel: '整合两边逻辑',
  mergedNote: '保留满减券，同时接入礼品卡，并用 Math.max(0, …) 防止抵扣后出现负数。',
  oursNote: '只剩满减券逻辑，礼品卡抵扣丢失，pre-push 校验不会通过。',
  theirsNote: '只剩礼品卡逻辑，满减券丢失，pre-push 校验不会通过。',
};

function m1PushGuard(state: GitState): string | null {
  const head = branchHead(state, 'main');
  if (!head) return '找不到本地 main 分支。';
  const tree = treeOf(state, head);
  const marked = containsConflictMarkers(tree);
  if (marked.length > 0) {
    return `HEAD 中仍包含冲突标记（${marked.join('、')}）。请先在本地完成一次干净的合并，把双方逻辑整合后再推送。`;
  }
  if (!m1HasBothFeatures(tree)) {
    return '结算台回归校验未通过：src/checkout.js 需要同时保留满减券（couponDiscount）与礼品卡（giftCardDiscount），且两套逻辑都可用。';
  }
  return null;
}

const M1_DECISION_OPTIONS: DecisionOption[] = [
  {
    id: 'revert',
    title: '先 revert 回滚这次合并',
    code: 'git revert -m 1 c4f1e2a',
    correct: false,
    explain:
      'revert 适合已经推送、被别人拉取的共享历史。坏合并还没出门，用它只会把带冲突标记的坏提交留在 main 的历史里，后面还得再回滚一次“回滚提交”。',
  },
  {
    id: 'reset',
    title: '本地回卷，再干净地合并一次',
    code: 'git reset --hard HEAD^1',
    correct: true,
    explain:
      '对。main 还没有共享，可以让它回到第一父提交 b7c2e10（合并前的 main），然后重新 git merge feature/gift-card，把冲突认真解对再提交。',
  },
  {
    id: 'push',
    title: '先强推远端，把坏合并覆盖掉',
    code: 'git push --force origin main',
    correct: false,
    explain:
      '远端现在还是干净的 b7c2e10，根本没有东西需要覆盖；而且 main 是受保护分支，任何强制推送都会被拒绝。',
  },
];

/* ========================================================================== */
/* M2 · 误合已推送，回滚后修复要重新上线                                       */
/* ========================================================================== */

const M2_BASE = '1a7c9e2';
const M2_MAIN_DOC = '4c0f7a6';
const M2_F1 = '3b81d0f';
const M2_F2 = '7d2e4b1';
const M2_MERGE = 'b5a0c3f';
const M2_REVERT = 'e6c2d90';
const M2_FIX = 'f9a3c57';
const M2_FEATURE = 'feature/auto-refund';

const m2ReadmeBase = lines('# 退款服务', '', 'GitAtlas 演练仓库：自动退款流程。');
const m2ReadmeMain = lines('# 退款服务', '', 'GitAtlas 演练仓库：自动退款流程。', '', '> 人工退款入口：财务后台 → 退款工单。');

const m2RefundBase = lines('export function refundMode(order) {', "  return 'manual';", '}');
const m2RefundFeature = lines(
  'export function refundMode(order) {',
  "  return order.paid && order.amount <= 200 ? 'auto' : 'manual';",
  '}',
);

const m2DocsFlow = lines(
  '# 自动退款流程',
  '',
  '- 已支付且金额 ≤ 200 元：自动通过',
  '- 其他订单：转人工审核',
);

const m2VerifyScript = lines(
  '// 退款回归校验（发布前必须通过）',
  '// 1. 已支付且金额 <= 200 的订单 -> auto',
  '// 2. 超过 200 元或未支付的订单 -> manual',
  'export const REFUND_REGRESSION_CASES = 2;',
);

const M2_T0: FileMap = { 'README.md': m2ReadmeBase, 'src/refund.js': m2RefundBase };
const M2_TMAIN: FileMap = { 'README.md': m2ReadmeMain, 'src/refund.js': m2RefundBase };
const M2_TF1: FileMap = { 'README.md': m2ReadmeBase, 'src/refund.js': m2RefundFeature };
const M2_TF2: FileMap = {
  'README.md': m2ReadmeBase,
  'src/refund.js': m2RefundFeature,
  'docs/refund-flow.md': m2DocsFlow,
};
const M2_TMERGE: FileMap = {
  'README.md': m2ReadmeMain,
  'src/refund.js': m2RefundFeature,
  'docs/refund-flow.md': m2DocsFlow,
};
const M2_TREVERT: FileMap = { 'README.md': m2ReadmeMain, 'src/refund.js': m2RefundBase };
const M2_TF3: FileMap = {
  'README.md': m2ReadmeBase,
  'src/refund.js': m2RefundFeature,
  'docs/refund-flow.md': m2DocsFlow,
  'scripts/verify-refund.mjs': m2VerifyScript,
};

function createM2InitialState(): GitState {
  const commits: Commit[] = [
    seedCommit({ sha: M2_BASE, message: 'chore: 初始化退款服务', parents: [], tree: M2_T0, lane: 0, date: '2026-12-08 10:00' }),
    seedCommit({
      sha: M2_MAIN_DOC,
      message: 'docs: 补充人工退款入口说明',
      parents: [M2_BASE],
      tree: M2_TMAIN,
      lane: 0,
      date: '2026-12-09 11:20',
    }),
    seedCommit({
      sha: M2_F1,
      message: 'feat: 自动退款核心规则',
      parents: [M2_BASE],
      tree: M2_TF1,
      lane: 1,
      date: '2026-12-10 09:40',
      tone: 'feature',
    }),
    seedCommit({
      sha: M2_F2,
      message: 'docs: 补充自动退款流程说明',
      parents: [M2_F1],
      tree: M2_TF2,
      lane: 1,
      date: '2026-12-10 10:15',
      tone: 'feature',
    }),
    seedCommit({
      sha: M2_MERGE,
      message: "Merge branch 'feature/auto-refund' into main",
      parents: [M2_MAIN_DOC, M2_F2],
      tree: M2_TMERGE,
      lane: 0,
      date: '2026-12-12 16:05',
      tone: 'merge',
    }),
    seedCommit({
      sha: M2_REVERT,
      message: 'Revert "Merge branch \'feature/auto-refund\' into main"',
      parents: [M2_MERGE],
      tree: M2_TREVERT,
      lane: 0,
      date: '2026-12-15 08:30',
      tone: 'revert',
    }),
    seedCommit({
      sha: M2_FIX,
      message: 'test: 增加退款回归校验脚本',
      parents: [M2_F2],
      tree: M2_TF3,
      lane: 1,
      date: '2026-12-22 19:10',
      tone: 'feature',
    }),
  ];
  const state = buildInitialState({
    caseId: 'm2',
    commits,
    headBranch: 'main',
    remoteHeads: { main: M2_REVERT },
    origHead: M2_MERGE,
    reflog: [
      { sha: M2_REVERT, message: 'commit: Revert "Merge branch \'feature/auto-refund\' into main"' },
      { sha: M2_MERGE, message: "commit (merge): Merge branch 'feature/auto-refund' into main" },
      { sha: M2_MAIN_DOC, message: 'commit: docs: 补充人工退款入口说明' },
      { sha: M2_BASE, message: 'commit (initial): chore: 初始化退款服务' },
    ],
  });
  state.refs[localBranchRef(M2_FEATURE)] = M2_FIX;
  return state;
}

/* ========================================================================== */
/* M3 · fast-forward 发布后整体撤回                                            */
/* ========================================================================== */

const M3_BASE = '6e0d2a4';
const M3_C1 = 'a93f1c5';
const M3_C2 = '5c7b2e0';
const M3_C3 = '2f8d6b9';
const M3_FEATURE = 'feature/gift-wrap';

const m3Readme = lines('# 商城结算', '', 'GitAtlas 演练仓库：礼品包装功能。');

const m3CheckoutBase = lines(
  'export function checkoutSummary(items) {',
  '  return `商品 ${items.length} 件`;',
  '}',
);

const m3GiftWrap = lines(
  'export const GIFT_WRAP_FEE = 8;',
  '',
  'export function hasGiftWrap(order) {',
  '  return Boolean(order.giftWrap);',
  '}',
);

const m3GiftWrapTest = lines(
  "import { GIFT_WRAP_FEE, hasGiftWrap } from './gift-wrap.js';",
  '',
  'export function runGiftWrapChecks() {',
  '  return GIFT_WRAP_FEE === 8 && hasGiftWrap({ giftWrap: true });',
  '}',
);

const m3CheckoutWrap = lines(
  "import { GIFT_WRAP_FEE, hasGiftWrap } from './gift-wrap.js';",
  '',
  'export function checkoutSummary(order) {',
  '  const fee = hasGiftWrap(order) ? GIFT_WRAP_FEE : 0;',
  '  return `商品 ${order.items.length} 件，礼品包装 ${fee} 元`;',
  '}',
);

const M3_T0: FileMap = { 'README.md': m3Readme, 'src/checkout.js': m3CheckoutBase };
const M3_TC1: FileMap = { ...M3_T0, 'src/gift-wrap.js': m3GiftWrap };
const M3_TC2: FileMap = { ...M3_TC1, 'src/gift-wrap.test.js': m3GiftWrapTest };
const M3_TC3: FileMap = { ...M3_TC2, 'src/checkout.js': m3CheckoutWrap };

function createM3InitialState(): GitState {
  const commits: Commit[] = [
    seedCommit({ sha: M3_BASE, message: 'chore: 初始化商城结算', parents: [], tree: M3_T0, lane: 0, date: '2026-12-02 09:00' }),
    seedCommit({
      sha: M3_C1,
      message: 'feat: 新增礼品包装模块',
      parents: [M3_BASE],
      tree: M3_TC1,
      lane: 1,
      date: '2026-12-05 14:10',
      tone: 'feature',
    }),
    seedCommit({
      sha: M3_C2,
      message: 'test: 补充礼品包装单元测试',
      parents: [M3_C1],
      tree: M3_TC2,
      lane: 1,
      date: '2026-12-05 15:25',
      tone: 'feature',
    }),
    seedCommit({
      sha: M3_C3,
      message: 'feat: 结算台接入礼品包装',
      parents: [M3_C2],
      tree: M3_TC3,
      lane: 1,
      date: '2026-12-06 11:30',
      tone: 'feature',
    }),
  ];
  const state = buildInitialState({
    caseId: 'm3',
    commits,
    headBranch: 'main',
    remoteHeads: { main: M3_C3 },
    origHead: M3_BASE,
    reflog: [
      { sha: M3_C3, message: 'merge feature/gift-wrap: Fast-forward' },
      { sha: M3_C2, message: 'commit: test: 补充礼品包装单元测试' },
      { sha: M3_C1, message: 'commit: feat: 新增礼品包装模块' },
      { sha: M3_BASE, message: 'commit (initial): chore: 初始化商城结算' },
    ],
  });
  state.refs[localBranchRef(M3_FEATURE)] = M3_C3;
  return state;
}

/* ========================================================================== */
/* 案例定义                                                                    */
/* ========================================================================== */

const m1: CaseDefinition = {
  id: 'm1',
  module: 'merge',
  code: 'M1',
  index: '01',
  title: '坏合并已经提交，发布前五分钟',
  hook: '坏合并还没推送，但冲突标记已经被 commit 了',
  summary: '解冲突时把 <<<<<<< 标记一并提交，main 的历史里躺着一个不能发布的合并提交。坏合并尚未推送、也无人拉取——你要把它从历史里干净地拿掉，再重新合并。',
  constraints: ['坏合并未推送', 'origin/main 仍停在 b7c2e10', 'feature/gift-card 不能丢', 'pre-push 校验开启', 'main 受保护'],
  brief: [
    '周五 17:40，feature/gift-card 被合进 main。解冲突时有人把带 <<<<<<< 标记的 src/checkout.js 一并提交了；发布脚本还没跑，origin/main 仍停在合并前的 b7c2e10。',
    '好消息：这次合并没有推送，也没人拉取。你要在本地把坏合并从 main 的历史里拿掉，重新完成一次干净的合并——满减券与礼品卡必须同时生效，然后再普通推送。',
  ],
  rules: [
    '仓库启用了 pre-push 校验：HEAD 中存在冲突标记，或结算台缺少满减券 / 礼品卡任一能力时，远端会拒绝推送。',
    '远端 main 是受保护分支：任何 --force 或 --force-with-lease 都会被拒绝。',
  ],
  tags: ['reset --hard', 'merge 冲突', 'pre-push 校验'],
  duration: '约 10 分钟',
  difficulty: '进阶',
  accent: 'coral',
  workBranch: 'main',
  featureBranch: M1_FEATURE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'bad-merge-removed',
      label: '坏合并 c4f1e2a 已移出 main 历史',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return !isAncestor(s.commits, M1_BAD_MERGE, head);
      },
    },
    {
      id: 'clean-remerge',
      label: '重新完成合并：新 merge commit 的父提交是 b7c2e10 与 f2c9b03',
      check: (s) => {
        const head = branchHead(s, 'main');
        const commit = head ? s.commits[head] : undefined;
        if (!commit) return false;
        return (
          head !== M1_BAD_MERGE &&
          commit.parents.length === 2 &&
          commit.parents[0] === M1_MAIN &&
          commit.parents[1] === M1_F2
        );
      },
    },
    {
      id: 'both-features',
      label: '满减券与礼品卡同时生效',
      check: (s) => {
        const head = branchHead(s, 'main');
        return Boolean(head) && m1HasBothFeatures(treeOf(s, head));
      },
    },
    {
      id: 'no-markers',
      label: 'HEAD 中没有冲突标记残留',
      check: (s) => {
        const head = branchHead(s, 'main');
        return Boolean(head) && containsConflictMarkers(treeOf(s, head)).length === 0;
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已更新，并与本地 main 一致',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        const commit = s.commits[head];
        if (!commit || commit.parents.length !== 2 || commit.parents[0] !== M1_MAIN || commit.parents[1] !== M1_F2) return false;
        return s.remoteRefs[localBranchRef('main')] === head && s.refs[trackingRef(O, 'main')] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '坏合并还留在本地 main，尚未推送，也没人拉取。发布前想彻底修正这次合并，第一步应该做什么？',
    options: M1_DECISION_OPTIONS,
    successNote: '方向正确：本地回卷 → 重新合并 → 解冲突 → 普通推送。终端已解锁。',
  },
  hints: {
    l1: '坏合并还没推送，最干净的做法是让 main 回到合并前，再重新合并一次，不要在坏历史上叠 revert。pre-push 校验会拦截带冲突标记或缺功能的版本，不用担心误推。',
    l2: [
      { text: '先用一条命令回到合并前的 main（第一父提交）', command: 'git reset --hard HEAD^1' },
      { text: '再合并功能分支，冲突会在工作区重新出现', command: 'git merge feature/gift-card' },
      { text: '在冲突调解室整合双方逻辑后提交', command: 'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"' },
      { text: '最后普通推送到远端', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 此时 HEAD 是坏合并 c4f1e2a，它的第一父提交 b7c2e10 就是合并前的 main。可选：先建一条备份分支。', command: 'git branch backup/before-merge' },
      { text: '② 把本地 main 拨回合并前，暂存区与工作区一起回到干净状态。', command: 'git reset --hard HEAD^1' },
      { text: '③ 重新合并 feature/gift-card，src/checkout.js 会再次触发冲突。', command: 'git merge feature/gift-card' },
      { text: '④ 点击终端上方「解决冲突」，在冲突调解室选择「整合两边逻辑」并暂存（等价于编辑文件后 git add）。' },
      { text: '⑤ 提交这次合并。', command: 'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"' },
      { text: '⑥ 普通推送到 origin/main。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: '本地回卷，再干净地合并一次',
      summary: '坏合并未共享，直接把 main 拨回第一父提交（合并前的 main），重新合并并解决冲突，最后普通推送。',
      steps: [
        'git reset --hard HEAD^1',
        'git merge feature/gift-card',
        '在冲突调解室选择「整合两边逻辑」并暂存',
        'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"',
        'git push origin main',
      ],
      note: '适用前提：坏合并未推送、无人拉取。如果已经被推送或被别人拉取，请改用 git revert -m 1 并推送回滚提交。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '先留备份，再回卷',
      summary: '用备份分支固定坏合并，随时可查；其余步骤与推荐方案完全一致。',
      steps: [
        'git branch backup/before-merge',
        'git reset --hard HEAD~1',
        'git merge feature/gift-card',
        '在冲突调解室选择「整合两边逻辑」并暂存',
        'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"',
        'git push origin main',
      ],
      note: '在本次合并提交上，HEAD~1 与 HEAD^1 都指向 b7c2e10。备份分支不影响验收，但生产环境建议保留。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '在坏历史上叠 revert，或试图强推',
      summary: '没有推送过的坏合并应该被“拿掉”而不是“盖住”；强推共享分支则会被保护规则拒绝。',
      steps: [
        'git revert -m 1 HEAD    ← 坏合并仍留在 main 历史里，冲突标记也没有消失',
        'git push --force origin main    ← protected branch hook declined',
      ],
      note: '带冲突标记或缺功能的版本也会被 pre-push 校验拦截，远端不会更新。',
    },
  ],
  takeaway: '未共享的坏合并，回卷重做；共享后的坏合并，才用 revert 追加。',
  reportTitle: '坏合并已从 main 历史中移除。',
  reportNote: '你处理的是“还没出门”的事故：本地回卷最干净。记住先判断共享状态，再决定 reset 还是 revert。',
  initialState: createM1InitialState(),
  pushGuard: m1PushGuard,
  resolveSpecs: { 'src/checkout.js': m1ResolveSpec },
};

const m2: CaseDefinition = {
  id: 'm2',
  module: 'merge',
  code: 'M2',
  index: '02',
  title: '回滚已上线，修复完成要重新发布',
  hook: '旧功能被 revert -m 1 压住了，直接再 merge 不会回来',
  summary: 'feature/auto-refund 曾因事故被 git revert -m 1 回滚并推送到 main。现在修复已经提交在 feature 上，你要在保留回滚记录、不强推共享分支的前提下，让功能完整重新上线。',
  constraints: ['回滚已推送到 origin/main', 'feature 有 2 个旧提交 + 1 个新校验提交', 'main 受保护', '历史只能追加'],
  brief: [
    '上次 feature/auto-refund 合并后引发退款事故，团队用 git revert -m 1 生成了回滚提交 e6c2d90 并推送到 origin/main。',
    '现在 feature 上补了回归校验脚本 f9a3c57，业务要求今天重新上线。main 是共享分支，不能强推；你要在保留回滚记录的前提下恢复旧功能，并把新修复合进来。',
  ],
  rules: [
    'main 受保护：任何 --force 或 --force-with-lease 都会被远端拒绝，历史只能通过新提交向前推进。',
    '验收要求 feature 顶端的修复提交 f9a3c57 真正进入 main 的历史，而不只是把文件内容复制过来。',
  ],
  tags: ['revert -m 1', 'revert 的回滚', 'merge', '共享历史'],
  duration: '约 8 分钟',
  difficulty: '进阶',
  accent: 'amber',
  workBranch: 'main',
  featureBranch: M2_FEATURE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'restored',
      label: 'feature 的旧功能已恢复（自动退款规则 + 流程文档）',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        const tree = treeOf(s, head);
        return tree['src/refund.js'] === m2RefundFeature && tree['docs/refund-flow.md'] === m2DocsFlow;
      },
    },
    {
      id: 'fix-merged',
      label: '修复提交 f9a3c57 已真正合入 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return isAncestor(s.commits, M2_FIX, head) && treeOf(s, head)['scripts/verify-refund.mjs'] === m2VerifyScript;
      },
    },
    {
      id: 'history-kept',
      label: '回滚提交 e6c2d90 仍在 main 历史中，且新增了恢复提交',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return head !== M2_REVERT && isAncestor(s.commits, M2_REVERT, head);
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已同步到恢复后的 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        return (
          Boolean(head) &&
          head !== M2_REVERT &&
          s.remoteRefs[localBranchRef('main')] === head &&
          s.refs[trackingRef(O, 'main')] === head
        );
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '回滚提交 e6c2d90 已经推送到 origin/main，feature 修好后要重新上线。第一步应该怎么做？',
    options: [
      {
        id: 'merge-direct',
        title: '直接再 merge 一次 feature',
        code: 'git merge feature/auto-refund',
        correct: false,
        explain:
          '被 git revert -m 1 回滚掉的旧改动，不会因为重新 merge 就回来。Git 只会合入回滚之后的新提交，旧功能仍然缺席，甚至可能产生冲突。',
      },
      {
        id: 'revert-revert',
        title: '先回滚“回滚提交”，再合并 feature',
        code: 'git revert HEAD',
        correct: true,
        explain:
          '对。对回滚提交再 revert 会生成一个恢复提交，把旧功能带回来；随后 git merge feature/auto-refund 合入新修复 f9a3c57，最后普通推送。',
      },
      {
        id: 'reset-force',
        title: '把 main 重置到合并前再强推',
        code: 'git reset --hard b5a0c3f && git push --force',
        correct: false,
        explain:
          'main 是共享且受保护的分支：强推会被拒绝，而且它已经推送给了同事，重写历史会让所有人的本地仓库分叉。',
      },
    ],
    successNote: '方向正确：回滚“回滚提交” → 合并 feature → 普通推送。终端已解锁。',
  },
  hints: {
    l1: 'feature 的旧改动并没有消失，只是被回滚提交压住了。先撤销那次回滚（revert 的回滚），再把带修复的 feature 合进来，最后普通推送。',
    l2: [
      { text: '回滚当前的回滚提交（它就在 HEAD）', command: 'git revert HEAD' },
      { text: '合入带回归校验的 feature 分支', command: 'git merge feature/auto-refund' },
      { text: '普通推送到 origin/main', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 确认当前在 main 上，回滚提交 e6c2d90 就是 HEAD。', command: 'git status' },
      { text: '② 回滚“回滚提交”，Git 会生成一个恢复提交，自动退款规则与流程文档一起回来。', command: 'git revert HEAD' },
      { text: '③ 合并 feature/auto-refund，带入修复提交 f9a3c57 并生成合并提交。', command: 'git merge feature/auto-refund' },
      { text: '④ 普通推送即可：历史只增不减，完全不需要强制推送。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: '回滚“回滚提交”，再合并 feature',
      summary: '用 revert 撤销回滚提交（历史继续前进），再 merge feature 带入新修复，最后普通 push。',
      steps: ['git revert HEAD', 'git merge feature/auto-refund', 'git push origin main'],
      note: '这是 Git 官方推荐的“重新启用被回滚合并”的方式：先 revert 那个 revert，再合并后续提交。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '用完整 SHA 指定回滚提交',
      summary: '当回滚提交不在 HEAD 时，用 git log --oneline 找到它，再显式撤销。',
      steps: ['git revert e6c2d90', 'git merge feature/auto-refund', 'git push origin main'],
      note: '效果与推荐方案一致，验收只看最终状态与历史约束。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '直接重新 merge，或 reset + 强推',
      summary: '直接 merge 带不回被回滚的旧改动；重置共享 main 会抹掉回滚记录，强推也会被保护分支拒绝。',
      steps: [
        'git merge feature/auto-refund    ← 旧功能不会回来，只带入后续新提交',
        'git reset --hard b5a0c3f && git push --force origin main    ← protected branch hook declined',
      ],
      note: '共享分支的纠错方式是追加新提交，不是改写旧历史。',
    },
  ],
  takeaway: '回滚合并之后再上线：先 revert 那个 revert，再合并新提交。',
  reportTitle: '自动退款完整回归，回滚记录也保住了。',
  reportNote: '直接 merge 带不回被 -m 1 回滚的改动，这道题考的是“revert 的回滚”。共享历史只能前进，不能倒带。',
  initialState: createM2InitialState(),
};

const m3: CaseDefinition = {
  id: 'm3',
  module: 'merge',
  code: 'M3',
  index: '03',
  title: '快进发布上线，三个提交要一起撤回',
  hook: '没有 merge commit，不能 revert -m 1，也不能 reset 共享 main',
  summary: 'v1.8 的礼品包装功能通过 fast-forward 直接推上 main，没有产生合并提交。上线后发现计费错误，需要把整次发布的 3 个提交从新到旧撤回，并普通推送。',
  constraints: ['fast-forward 发布，无 merge commit', '3 个提交均已推送', 'main 受保护', '只能追加历史'],
  brief: [
    'v1.8 的礼品包装功能由 feature/gift-wrap 开发，发布时 main 直接快进到 2f8d6b9 并推送，没有产生合并提交。',
    '上线后包装费计算错误，需要立即撤回整个发布。改动的 3 个提交（a93f1c5、5c7b2e0、2f8d6b9）都已在 origin/main 上，而 main 受保护、同事也已经拉取。',
  ],
  rules: [
    'main 受保护：任何强制推送都会被拒绝，历史只能追加。',
    '这次发布是 fast-forward，不存在 merge commit；revert -m 1 不适用于这里的 HEAD。',
  ],
  tags: ['fast-forward', 'revert 多提交', '普通 push'],
  duration: '约 8 分钟',
  difficulty: '进阶',
  accent: 'teal',
  workBranch: 'main',
  featureBranch: M3_FEATURE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'release-undone',
      label: '礼品包装的 3 个提交改动已全部撤回',
      check: (s) => {
        const head = branchHead(s, 'main');
        return Boolean(head) && sameTree(treeOf(s, head), M3_T0);
      },
    },
    {
      id: 'history-appended',
      label: 'main 历史只增不减：发布提交仍在历史中，并新增回滚提交',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return head !== M3_C3 && isAncestor(s.commits, M3_C3, head) && isAncestor(s.commits, M3_BASE, head);
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已同步到回滚后的 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        return (
          Boolean(head) &&
          head !== M3_C3 &&
          s.remoteRefs[localBranchRef('main')] === head &&
          s.refs[trackingRef(O, 'main')] === head
        );
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: 'main 通过 fast-forward 发布了 3 个提交（没有 merge commit），并且已经推到 origin/main。要撤回这次发布，应该怎么做？',
    options: [
      {
        id: 'reset-force',
        title: 'reset 回发布前，再强推',
        code: 'git reset --hard 6e0d2a4 && git push --force',
        correct: false,
        explain:
          'main 是受保护的共享分支，强推会被直接拒绝；而且同事已经拉取过，重写历史会让所有人的仓库分叉。',
      },
      {
        id: 'revert-merge',
        title: '用 revert -m 1 回滚 HEAD',
        code: 'git revert -m 1 HEAD',
        correct: false,
        explain:
          'HEAD（2f8d6b9）是普通提交，不是合并提交，没有“主线父提交”可选；-m 只对 merge commit 有意义，这里会直接报错。',
      },
      {
        id: 'revert-list',
        title: '从新到旧逐个 revert 三个提交',
        code: 'git revert --no-commit HEAD HEAD~1 HEAD~2',
        correct: true,
        explain:
          '对。快进发布没有 merge commit，要把 C3、C2、C1 的改动逐个反向抵消，再用一个新的回滚提交记录结果，最后普通 git push。',
      },
    ],
    successNote: '方向正确：从新到旧撤销三个提交 → 提交回滚 → 普通推送。终端已解锁。',
  },
  hints: {
    l1: 'fast-forward 发布没有 merge commit，所以不能用 revert -m 1；也不能 reset 共享 main。把三个提交从新到旧逐个反向抵消，追加新的回滚提交，再普通推送。',
    l2: [
      { text: '一次性反向应用 C3、C2、C1，先只暂存', command: 'git revert --no-commit HEAD HEAD~1 HEAD~2' },
      { text: '把它们合成一个回滚提交', command: 'git commit -m "revert: 撤回礼品包装发布"' },
      { text: '普通推送到 origin/main', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 确认当前 main 顶端是 2f8d6b9（C3），且是 fast-forward 过来的普通提交。', command: 'git log --oneline -n 4' },
      { text: '② 参数会先全部解析：HEAD=C3、HEAD~1=C2、HEAD~2=C1，按从新到旧的顺序撤销并暂存。', command: 'git revert --no-commit HEAD HEAD~1 HEAD~2' },
      { text: '③ 检查无误后提交为一个回滚提交。', command: 'git commit -m "revert: 撤回礼品包装发布"' },
      { text: '④ 用普通推送更新 origin/main。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: '一次暂存，合成一个回滚提交',
      summary: '按从新到旧的顺序反向应用三个提交，合并成一个可审计的回滚提交，再普通推送。',
      steps: ['git revert --no-commit HEAD HEAD~1 HEAD~2', 'git commit -m "revert: 撤回礼品包装发布"', 'git push origin main'],
      note: '输入 git revert 时，三个参数会在执行前一次性解析，所以 --no-commit 期间 HEAD 不变也没有问题。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '生成三个独立回滚提交',
      summary: '不写 --no-commit，Git 会为每个被撤销的提交各生成一个 Revert 提交。',
      steps: ['git revert HEAD HEAD~1 HEAD~2', 'git push origin main'],
      note: '最终文件树与推荐方案完全一致，同样通过验收；适合需要逐个审计回滚记录的场景。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: 'reset 回发布前再强推，或对普通提交用 -m 1',
      summary: '共享 main 不能倒带；fast-forward 没有合并提交，-m 1 也无从谈起。',
      steps: [
        'git reset --hard 6e0d2a4 && git push --force origin main    ← protected branch hook declined',
        'git revert -m 1 HEAD    ← HEAD 不是合并提交，报错：mainline was specified but commit is not a merge',
      ],
      note: '只 revert 最后一个提交也不够：前两个提交的礼品包装模块与测试仍会留在代码里。',
    },
  ],
  takeaway: '快进发布没有 merge commit：从新到旧逐个 revert，普通推送。',
  reportTitle: '礼品包装发布已整体撤回，main 历史完好。',
  reportNote: '没有 merge commit 时，revert -m 1 帮不上忙；共享分支也不能 reset + 强推。多提交回滚的关键是：参数一次性解析、从新到旧、追加历史。',
  initialState: createM3InitialState(),
};

export const MERGE_CASES: CaseDefinition[] = [m1, m2, m3];

export function getMergeCase(id: string | undefined): CaseDefinition | undefined {
  return MERGE_CASES.find((item) => item.id === id);
}

export function hooksFor(def: CaseDefinition): EngineHooks {
  return {
    protectedBranches: def.protectedBranches,
    requireLease: def.requireLease,
    homeBranch: def.workBranch,
    pushGuard: def.pushGuard,
    resolveSpecs: def.resolveSpecs,
  };
}

export function resetCase(def: CaseDefinition): GitState {
  return cloneState(def.initialState);
}

export function runCaseCommand(def: CaseDefinition, state: GitState, input: string): CommandResult {
  return runCommand(state, input, hooksFor(def));
}

export function resolveCaseConflict(def: CaseDefinition, state: GitState, path: string, choice: ConflictChoice): ResolveOutcome {
  return resolveConflict(state, path, choice, hooksFor(def));
}

export function evaluateGoals(def: CaseDefinition, state: GitState): GoalResult[] {
  return def.goals.map((goal) => {
    let passed = false;
    try {
      passed = goal.check(state);
    } catch {
      passed = false;
    }
    return { id: goal.id, label: goal.label, passed };
  });
}

export function allGoalsPassed(results: GoalResult[]): boolean {
  return results.length > 0 && results.every((item) => item.passed);
}

export function answerDecision(
  def: CaseDefinition,
  state: GitState,
  optionId: string,
): { state: GitState; option: DecisionOption; correct: boolean } {
  const option = def.decision.options.find((item) => item.id === optionId);
  if (!option) throw new Error('未知的决策选项');
  const next = cloneState(state);
  if (option.correct) {
    next.session.decisionResolved = true;
  } else {
    next.session.decisionWrong += 1;
  }
  return { state: next, option, correct: option.correct };
}

/** 首次展开某级提示时调用；重复展开由 UI 自行避免 */
export function markHintRevealed(state: GitState): GitState {
  const next = cloneState(state);
  next.session.hintsRevealed += 1;
  return next;
}

export { headSha, treeOf };
