/**
 * 回滚篇三起事故案例：R1 / R2 / R3。
 * 主题是「用 revert 追加历史」：选对合并主线父提交、撤销一次回滚、按从新到旧回滚不连续的多个提交。
 */
import type { CaseId, CaseDefinition } from './types';
import { buildScenarioState, lines, seedCommit } from './cases';
import type { Commit, FileMap } from '../sim/model';
import { branchHead, isAncestor, sameTree, treeOf } from '../sim/revisions';

/* ========================================================================== */
/* R1 · 合并上线后算错账，紧急回滚不能误伤后续修复                              */
/* ========================================================================== */

const R1_BASE = '0f3a7c9';
const R1_MAIN = '4b8e2d1';
const R1_F1 = '9c1d6a4';
const R1_F2 = '2e7b5f8';
const R1_MERGE = 'a5d9c32';
const R1_HOT = 'c6e4b17';
const R1_FEATURE = 'feature/points-double';

const r1Readme = lines('# 积分结算', '', 'GitAtlas 演练仓库：运费规则与积分翻倍活动。');

const r1ShippingBase = lines('export function shippingFee(total) {', '  return total >= 99 ? 0 : 8;', '}');

const r1ShippingMain = lines(
  'export function shippingFee(total) {',
  '  return total >= 99 ? 0 : 8;',
  '}',
  '',
  "export const SHIPPING_RULE = '满 99 包邮';",
);

const r1ShippingHot = lines(
  'export function shippingFee(total) {',
  '  const rounded = Math.round(total * 100) / 100;',
  '  return rounded >= 99 ? 0 : 8;',
  '}',
  '',
  "export const SHIPPING_RULE = '满 99 包邮';",
);

const r1PointsBase = lines('export function pointsRate() {', '  return 1;', '}');
const r1PointsFeature = lines('export function pointsRate() {', '  return 2;', '}');

const r1CampaignDoc = lines(
  '# 积分翻倍活动',
  '',
  '- 活动期间：积分按 2 倍发放',
  '- 单笔订单最多奖励 2000 积分',
);

const R1_T0: FileMap = { 'README.md': r1Readme, 'src/shipping.js': r1ShippingBase, 'src/points.js': r1PointsBase };
const R1_TMAIN: FileMap = { ...R1_T0, 'src/shipping.js': r1ShippingMain };
const R1_TF1: FileMap = { ...R1_T0, 'src/points.js': r1PointsFeature };
const R1_TF2: FileMap = { ...R1_TF1, 'docs/points-campaign.md': r1CampaignDoc };
const R1_TMERGE: FileMap = {
  ...R1_TMAIN,
  'src/points.js': r1PointsFeature,
  'docs/points-campaign.md': r1CampaignDoc,
};
const R1_THOT: FileMap = { ...R1_TMERGE, 'src/shipping.js': r1ShippingHot };

function createR1InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: R1_BASE, message: 'chore: 初始化积分结算', parents: [], tree: R1_T0, lane: 0, date: '2026-12-11 09:10' }),
    seedCommit({
      sha: R1_MAIN,
      message: 'feat: 新增运费规则',
      parents: [R1_BASE],
      tree: R1_TMAIN,
      lane: 0,
      date: '2026-12-12 11:30',
    }),
    seedCommit({
      sha: R1_F1,
      message: 'feat: 积分翻倍活动',
      parents: [R1_BASE],
      tree: R1_TF1,
      lane: 1,
      date: '2026-12-12 14:05',
      tone: 'feature',
    }),
    seedCommit({
      sha: R1_F2,
      message: 'chore: 补充积分翻倍文案',
      parents: [R1_F1],
      tree: R1_TF2,
      lane: 1,
      date: '2026-12-12 14:40',
      tone: 'feature',
    }),
    seedCommit({
      sha: R1_MERGE,
      message: "Merge branch 'feature/points-double' into main",
      parents: [R1_MAIN, R1_F2],
      tree: R1_TMERGE,
      lane: 0,
      date: '2026-12-13 10:20',
      tone: 'merge',
    }),
    seedCommit({
      sha: R1_HOT,
      message: 'fix: 修复运费四舍五入',
      parents: [R1_MERGE],
      tree: R1_THOT,
      lane: 0,
      date: '2026-12-14 16:45',
    }),
  ];
  const state = buildScenarioState({
    caseId: 'r1',
    commits,
    headBranch: 'main',
    branches: { main: R1_HOT, [R1_FEATURE]: R1_F2 },
    remote: { main: R1_HOT },
    origHead: R1_HOT,
    reflog: [
      { sha: R1_HOT, message: 'commit: fix: 修复运费四舍五入' },
      { sha: R1_MERGE, message: "commit (merge): Merge branch 'feature/points-double' into main" },
      { sha: R1_F2, message: 'commit: chore: 补充积分翻倍文案' },
      { sha: R1_F1, message: 'commit: feat: 积分翻倍活动' },
      { sha: R1_MAIN, message: 'commit: feat: 新增运费规则' },
      { sha: R1_BASE, message: 'commit (initial): chore: 初始化积分结算' },
    ],
  });
  return state;
}

const r1: CaseDefinition = {
  id: 'r1',
  module: 'revert',
  code: 'R1',
  index: '04',
  title: '合并上线后算错账，紧急回滚不能误伤后续修复',
  hook: '合并提交已推送，回滚只能追加历史；-m 选错主线父提交会误伤 main 自己的改动',
  summary:
    'feature/points-double 合并上线后积分算错账，必须撤回。但合并提交之后 main 又补了一个运费修复，不能跟着陪葬；共享 main 不能 reset、不能强推，只能 revert —— 而 revert 合并提交必须用 -m 指定主线父提交。',
  constraints: ['合并已推送且被拉取', '后续运费修复必须保留', 'main 受保护', '历史只能追加'],
  brief: [
    'v1.9 发布时，feature/points-double 被合进 main 并推送：积分翻倍规则与活动文案随合并提交 a5d9c32 上线。合并之后，main 又补了一个运费四舍五入的修复 c6e4b17。',
    '上线后财务发现积分翻倍与运费规则叠加时会算错账，决定立即撤回积分翻倍。你要只撤销这次合并带来的改动，保留后续运费修复；main 是共享分支，已被同事拉取，只能追加历史。',
  ],
  rules: [
    'main 受保护：任何 --force / --force-with-lease 都会被远端拒绝，历史只能通过新提交向前推进。',
    '回滚只能撤销合并提交中「功能分支一侧」带来的改动；运费修复 c6e4b17 与合并前的 main 提交都必须原样保留。',
  ],
  tags: ['revert -m 1', '合并提交回滚', '共享历史'],
  duration: '约 8 分钟',
  difficulty: '进阶',
  accent: 'amber',
  workBranch: 'main',
  featureBranch: R1_FEATURE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'feature-removed',
      label: '积分翻倍改动已撤回（points.js 回到 1 倍，活动文案已删除）',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        const tree = treeOf(s, head);
        return tree['src/points.js'] === r1PointsBase && !('docs/points-campaign.md' in tree);
      },
    },
    {
      id: 'hotfix-kept',
      label: '后续运费修复 c6e4b17 仍在历史中，且 HEAD 保留了修复后的 src/shipping.js',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return isAncestor(s.commits, R1_HOT, head) && treeOf(s, head)['src/shipping.js'] === r1ShippingHot;
      },
    },
    {
      id: 'history-appended',
      label: '合并提交 a5d9c32 与回滚前的提交都留在历史里，并新增了回滚提交',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return (
          head !== R1_HOT &&
          isAncestor(s.commits, R1_MERGE, head) &&
          isAncestor(s.commits, R1_MAIN, head) &&
          isAncestor(s.commits, R1_HOT, head)
        );
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已同步到回滚后的 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head || head === R1_HOT) return false;
        return s.remoteRefs['refs/heads/main'] === head && s.refs['refs/remotes/origin/main'] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question:
      '合并提交 a5d9c32 已经推送到共享 main，之后又有运费修复 c6e4b17。现在要撤回积分翻倍，第一步应该怎么做？',
    options: [
      {
        id: 'reset-force',
        title: 'reset 到合并前，再强推 main',
        code: 'git reset --hard 4b8e2d1 && git push --force origin main',
        correct: false,
        explain:
          'main 是受保护的共享分支，强推会被直接拒绝；而且 reset 到 4b8e2d1 会把后面的运费修复 c6e4b17 一起丢掉，同事的本地历史也会分叉。',
      },
      {
        id: 'revert-merge-m1',
        title: 'revert 这次合并，-m 1 指明主线父提交',
        code: 'git revert -m 1 a5d9c32',
        correct: true,
        explain:
          '对。合并提交有两个父提交：第一父 4b8e2d1 是合并前 main 的位置。用 -m 1 指定它，Git 只反向抵消功能分支带来的改动；后续运费修复原样保留，最后普通 push。',
      },
      {
        id: 'revert-merge-m2',
        title: 'revert 这次合并，-m 2 指定功能分支为主线',
        code: 'git revert -m 2 a5d9c32',
        correct: false,
        explain:
          '-m 2 把功能分支当作主线，等于反向应用 main 一侧的改动：会试图撤掉运费规则，并与后续的运费修复冲突，方向完全错了。',
      },
    ],
    successNote: '方向正确：revert -m 1 撤回合并带来的功能分支改动，再普通推送。终端已解锁。',
  },
  hints: {
    l1: '共享 main 只能追加。你要撤的是「合并提交带来的那部分改动」：用 revert 并告诉 Git 哪条是主线父提交。合并之后的运费修复不在回滚范围内，必须原样留下。',
    l2: [
      { text: '看清主线上的合并提交与它后面的运费修复', command: 'git log --oneline --first-parent -n 4' },
      { text: '以第一父提交为主线，反向撤销这次合并带来的改动', command: 'git revert -m 1 a5d9c32' },
      { text: '普通推送到共享 main', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 确认主线顺序：c6e4b17（运费修复）← a5d9c32（合并）← 4b8e2d1（合并前的 main）。', command: 'git log --oneline --first-parent -n 4' },
      { text: '② -m 1 表示以第一父提交 4b8e2d1 为主线，只反向撤销 feature/points-double 带来的积分与文案改动。', command: 'git revert -m 1 a5d9c32' },
      { text: '③ 检查结果：src/points.js 回到 1 倍、docs/points-campaign.md 已删除，src/shipping.js 仍是修复后的四舍五入版本（可用 git diff HEAD^ 对比）。', command: 'git status' },
      { text: '④ 普通推送即可，不需要也不允许强推。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'revert -m 1 撤回合并，再普通推送',
      summary: '合并提交已经推送：用 -m 1 指明「合并前所在的 main」为主线父提交，只抵消功能分支带来的改动，后续运费修复不动。',
      steps: ['git log --oneline --first-parent -n 4', 'git revert -m 1 a5d9c32', 'git push origin main'],
      note: '为什么是 -m 1：合并提交 a5d9c32 的第一父提交 4b8e2d1 是合并前 main 的位置，Git 反向应用的是「合并相对主线引入的变化」。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '--no-commit 后自定义回滚提交说明',
      summary: '先把反向改动放进暂存区检查，再用更贴合业务的说明提交。',
      steps: ['git revert -n -m 1 a5d9c32', 'git commit -m "revert: 撤回积分翻倍活动"', 'git push origin main'],
      note: '-n 与 -m 1 可以一起写；最终文件树与历史形状和推荐方案一致，只是提交说明由你决定。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '选错主线父提交，或 reset + 强推',
      summary: '-m 2 会把功能分支当主线，反向抵消 main 自己的改动并在 src/shipping.js 冲突；reset 共享 main 会丢掉运费修复，强推也会被保护分支拒绝。',
      steps: [
        'git revert -m 2 a5d9c32    ← 反向应用了 main 一侧的改动，与后续运费修复冲突',
        'git reset --hard 4b8e2d1 && git push --force origin main    ← protected branch hook declined，还会丢掉运费修复',
      ],
      note: '不带 -m 直接 revert 合并提交也会报错：commit a5d9c32 is a merge but no -m option was given。',
    },
  ],
  takeaway: '回滚已推送的合并提交：用 revert -m 1 指明主线父提交，只撤功能分支的改动，合并后的后续提交不会被误伤。',
  reportTitle: '积分翻倍已撤回，运费修复完好无损。',
  reportNote: '这道题的关键是分清「合并带来的改动」和「合并之后的改动」：-m 1 让 revert 只反向抵消功能分支那一侧，共享历史继续向前。',
  initialState: createR1InitialState(),
};

/* ========================================================================== */
/* R2 · 回滚过头：三个提交一起撤回，只恢复其中一个                              */
/* ========================================================================== */

const R2_BASE = '8d4b1e6';
const R2_C1 = '3a9f5c2';
const R2_C2 = 'b6e2d84';
const R2_C3 = '5f1a7c3';
const R2_RV3 = 'd7c3a19';
const R2_RV2 = '0e5b8f2';
const R2_RV1 = '9b2d6e4';
const R2_RELEASE = 'release/v2.1';

const r2ReadmeBase = lines('# 财务台', '', 'GitAtlas 演练仓库：发票导出与账期切换。');
const r2ReadmeDocs = lines(
  '# 财务台',
  '',
  'GitAtlas 演练仓库：发票导出与账期切换。',
  '',
  '> 使用前请先在「设置 → 开票信息」维护抬头。',
);

const r2LedgerBase = lines(
  'export function ledgerBalance(entries) {',
  '  return entries.reduce((sum, item) => sum + item.amount, 0);',
  '}',
);

const r2ReportBase = lines('export function renderReport(entries) {', '  return `共 ${entries.length} 条流水`;', '}');

const r2ReportInvoice = lines(
  "import { buildInvoiceRows } from './invoice-export.js';",
  '',
  'export function renderReport(entries) {',
  '  const rows = buildInvoiceRows(entries);',
  '  return `共 ${entries.length} 条流水，${rows.length} 条可开票`;',
  '}',
);

const r2Invoice = lines(
  'export function buildInvoiceRows(entries) {',
  '  return entries.filter((item) => item.invoiced);',
  '}',
);

const r2Period = lines(
  "export const PERIOD_OPTIONS = ['本月', '上月', '本季度'];",
  '',
  'export function switchPeriod(current, next) {',
  '  return PERIOD_OPTIONS.includes(next) ? next : current;',
  '}',
);

const R2_T0: FileMap = { 'README.md': r2ReadmeBase, 'src/ledger.js': r2LedgerBase, 'src/report.js': r2ReportBase };
const R2_T1: FileMap = { ...R2_T0, 'README.md': r2ReadmeDocs };
const R2_T2: FileMap = { ...R2_T1, 'src/report.js': r2ReportInvoice, 'src/invoice-export.js': r2Invoice };
const R2_T3: FileMap = { ...R2_T2, 'src/period-switch.js': r2Period };

function createR2InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: R2_BASE, message: 'chore: 初始化财务台', parents: [], tree: R2_T0, lane: 0, date: '2026-11-28 09:30' }),
    seedCommit({
      sha: R2_C1,
      message: 'docs: 更新财务台使用说明',
      parents: [R2_BASE],
      tree: R2_T1,
      lane: 0,
      date: '2026-12-01 10:15',
    }),
    seedCommit({
      sha: R2_C2,
      message: 'feat: 新增发票导出接口',
      parents: [R2_C1],
      tree: R2_T2,
      lane: 0,
      date: '2026-12-01 15:20',
    }),
    seedCommit({
      sha: R2_C3,
      message: 'feat: 新增账期切换按钮',
      parents: [R2_C2],
      tree: R2_T3,
      lane: 0,
      date: '2026-12-02 11:05',
    }),
    seedCommit({
      sha: R2_RV3,
      message: 'Revert "feat: 新增账期切换按钮"',
      parents: [R2_C3],
      tree: R2_T2,
      lane: 0,
      date: '2026-12-06 09:00',
      tone: 'revert',
    }),
    seedCommit({
      sha: R2_RV2,
      message: 'Revert "feat: 新增发票导出接口"',
      parents: [R2_RV3],
      tree: R2_T1,
      lane: 0,
      date: '2026-12-06 09:02',
      tone: 'revert',
    }),
    seedCommit({
      sha: R2_RV1,
      message: 'Revert "docs: 更新财务台使用说明"',
      parents: [R2_RV2],
      tree: R2_T0,
      lane: 0,
      date: '2026-12-06 09:04',
      tone: 'revert',
    }),
  ];
  return buildScenarioState({
    caseId: 'r2',
    commits,
    headBranch: 'main',
    branches: { main: R2_RV1, [R2_RELEASE]: R2_C3 },
    remote: { main: R2_RV1 },
    origHead: null,
    reflog: [
      { sha: R2_RV1, message: 'revert: Revert "docs: 更新财务台使用说明"' },
      { sha: R2_RV2, message: 'revert: Revert "feat: 新增发票导出接口"' },
      { sha: R2_RV3, message: 'revert: Revert "feat: 新增账期切换按钮"' },
      { sha: R2_C3, message: 'commit: feat: 新增账期切换按钮' },
      { sha: R2_C2, message: 'commit: feat: 新增发票导出接口' },
      { sha: R2_C1, message: 'commit: docs: 更新财务台使用说明' },
      { sha: R2_BASE, message: 'commit (initial): chore: 初始化财务台' },
    ],
  });
}

const r2: CaseDefinition = {
  id: 'r2',
  module: 'revert',
  code: 'R2',
  index: '05',
  title: '回滚过头：只把误撤的发票导出找回来',
  hook: '回滚提交也是普通提交；想恢复哪一个，就对「撤销它的那个回滚提交」再 revert',
  summary:
    'v2.1 出事故时把三个提交从新到旧逐个 revert 并推送。复盘后确认「发票导出」本身没问题、必须恢复，另外两项继续回滚。不能强推共享 main，也不能重新 merge 把旧账翻出来——你要精准地只撤销其中一个回滚提交。',
  constraints: ['三个回滚提交均已推送', '只恢复发票导出', '其余两项保持回滚', 'main 受保护'],
  brief: [
    'v2.1 发布后接连出问题，团队把三个提交（docs 说明 3a9f5c2、发票导出 b6e2d84、账期切换 5f1a7c3）从新到旧逐个 revert，并推送到了 origin/main。',
    '复盘后确认：发票导出本身没有问题，是被一起回滚的「无辜功能」，今天必须恢复；账期切换与文档更新继续回滚。工作区已经干净，main 是共享分支，历史只能追加。',
  ],
  rules: [
    'main 受保护：不能 reset 改写历史，也不能强推。',
    '只恢复发票导出接口（src/invoice-export.js 与 src/report.js 的接入）；账期切换与文档更新必须保持已回滚状态。',
  ],
  tags: ['revert 的回滚', '精准恢复', '共享历史'],
  duration: '约 8 分钟',
  difficulty: '进阶',
  accent: 'amber',
  workBranch: 'main',
  featureBranch: R2_RELEASE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'invoice-restored',
      label: '发票导出已恢复（src/invoice-export.js 与 report.js 的接入都回来了）',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        const tree = treeOf(s, head);
        return tree['src/invoice-export.js'] === r2Invoice && tree['src/report.js'] === r2ReportInvoice;
      },
    },
    {
      id: 'others-reverted',
      label: '其他两项保持回滚（README 仍是初始版本，账期切换文件不存在）',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        const tree = treeOf(s, head);
        return tree['README.md'] === r2ReadmeBase && !('src/period-switch.js' in tree);
      },
    },
    {
      id: 'history-appended',
      label: '三个回滚提交仍留在历史中，并在其上新增了一个恢复提交',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return head !== R2_RV1 && isAncestor(s.commits, R2_RV1, head) && isAncestor(s.commits, R2_C3, head);
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已同步到恢复后的 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head || head === R2_RV1) return false;
        return s.remoteRefs['refs/heads/main'] === head && s.refs['refs/remotes/origin/main'] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '三个回滚提交都在 origin/main 上，现在只想恢复「发票导出」这一项。第一步应该怎么做？',
    options: [
      {
        id: 'remerge-release',
        title: '重新 merge 一次 release/v2.1',
        code: 'git merge release/v2.1',
        correct: false,
        explain:
          'release/v2.1 顶端的提交早在之前就合进过 main，只是被回滚提交抵消了；再 merge 只会得到 Already up to date，被回滚的旧改动不会回来。',
      },
      {
        id: 'revert-the-revert',
        title: '对「撤销发票导出的那个回滚提交」再 revert',
        code: 'git revert 0e5b8f2',
        correct: true,
        explain:
          '对。回滚提交本身也是普通提交：0e5b8f2 撤销了发票导出，对它再 revert 就能只把发票导出的改动恢复回来，另外两个回滚不受影响，历史也只增不减。',
      },
      {
        id: 'reset-force',
        title: 'reset 回发票导出那个提交，再强推',
        code: 'git reset --hard b6e2d84 && git push --force origin main',
        correct: false,
        explain:
          '会抹掉三个回滚提交和它们之后的历史，而且 main 受保护、强推会被直接拒绝；共享分支不能用倒带的方式「恢复」。',
      },
    ],
    successNote: '方向正确：revert 撤销「撤销发票导出的那个回滚提交」，再普通推送。终端已解锁。',
  },
  hints: {
    l1: '回滚提交不是「删除」，只是一次反向提交。想恢复某一个被回滚的提交，找到撤销它的那个回滚提交，对它再 revert 一次；其余回滚保持不动。',
    l2: [
      { text: '在历史里找到撤销「发票导出」的那条 Revert 提交', command: 'git log --oneline -n 8' },
      { text: '对这条回滚提交再 revert，精准恢复发票导出', command: 'git revert 0e5b8f2' },
      { text: '普通推送到共享 main', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 查看历史：0e5b8f2 的提交信息是 Revert "feat: 新增发票导出接口"，它就是撤销发票导出的回滚提交。', command: 'git log --oneline -n 8' },
      { text: '② 对 0e5b8f2 再 revert：反向抵消这次回滚，只把发票导出的文件与 report.js 接入带回来。', command: 'git revert 0e5b8f2' },
      { text: '③ 检查：src/invoice-export.js 回来了、src/report.js 恢复发票接入；README 仍是初始版本、src/period-switch.js 仍不存在。', command: 'git status' },
      { text: '④ 普通推送即可。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'revert 撤销发票导出的那个回滚提交',
      summary: '对 0e5b8f2（Revert "feat: 新增发票导出接口"）再执行一次 revert，只恢复这一项改动，再普通推送。',
      steps: ['git log --oneline -n 8', 'git revert 0e5b8f2', 'git push origin main'],
      note: '回滚提交也是普通提交，对它 revert 会生成一个恢复提交；历史只增不减，完全符合共享分支约束。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '--no-commit 后自定义恢复提交说明',
      summary: '先反向抵消回滚并检查暂存区，再用更清晰的提交说明提交。',
      steps: ['git revert --no-commit 0e5b8f2', 'git commit -m "restore: 恢复发票导出接口"', 'git push origin main'],
      note: '最终文件树与验收结果完全一致；适合需要写清恢复原因的场景。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '重新 merge 旧分支，或 reset + 强推',
      summary: '旧提交本来就在 main 历史里（被回滚抵消），merge 什么也不会带回来；reset 共享 main 会抹掉回滚记录，强推也会被拒绝。',
      steps: [
        'git merge release/v2.1    ← Already up to date，被回滚的改动不会回来',
        'git reset --hard b6e2d84 && git push --force origin main    ← protected branch hook declined',
      ],
      note: '也不要把三个功能全部重新上线：账期切换与文档更新必须继续保持已回滚。',
    },
  ],
  takeaway: '回滚提交也是普通提交：想恢复被回滚的某一项，就 revert 撤销它的那个回滚提交；直接重新 merge 是带不回来的。',
  reportTitle: '发票导出已恢复，其余两项回滚保持不变。',
  reportNote: '「revert 的回滚」是共享分支上最常用的精准恢复手法：不动历史、不误伤其他回滚，普通推送即可。',
  initialState: createR2InitialState(),
};

/* ========================================================================== */
/* R3 · 夹心回滚：撤掉首尾两个提交，中间修复与后续监控必须保留                  */
/* ========================================================================== */

const R3_BASE = '1b6d9f3';
const R3_C1 = '7c2e5a8';
const R3_C2 = 'e3a7b16';
const R3_C3 = '4d8f1c9';
const R3_C4 = 'a7b3e92';
const R3_RELEASE = 'release/v1.5';

const r3Readme = lines('# 会员结算', '', 'GitAtlas 演练仓库：会员价、登录态与性能监控。');

const r3PricingBase = lines('export function calcPrice(item) {', '  return item.price;', '}');

const r3PricingMember = lines(
  "import { memberPrice } from './member-price.js';",
  '',
  'export function calcPrice(item, user) {',
  '  return memberPrice(item, user);',
  '}',
);

const r3MemberModule = lines(
  'export function memberPrice(item, user) {',
  '  return user.isMember ? item.price * 0.8 : item.price;',
  '}',
);

const r3PricingStacked = lines(
  "import { memberPrice } from './member-price.js';",
  "import { stackedPromo } from './stacked-promo.js';",
  '',
  'export function calcPrice(item, user) {',
  '  return stackedPromo(memberPrice(item, user), item);',
  '}',
);

const r3StackedModule = lines(
  'export function stackedPromo(price, item) {',
  '  return item.coupon ? price - item.coupon : price;',
  '}',
);

const r3AuthBase = lines('export function isSessionValid(session) {', '  return Boolean(session.token);', '}');

const r3AuthFix = lines(
  'export function isSessionValid(session) {',
  '  return Boolean(session.token) && session.expiresAt > Date.now();',
  '}',
);

const r3Monitor = lines('export function track(name, payload) {', '  console.debug(`[perf] ${name}`, payload);', '}');

const R3_T0: FileMap = { 'README.md': r3Readme, 'src/pricing.js': r3PricingBase, 'src/auth.js': r3AuthBase };
const R3_TC1: FileMap = { ...R3_T0, 'src/pricing.js': r3PricingMember, 'src/member-price.js': r3MemberModule };
const R3_TC2: FileMap = { ...R3_TC1, 'src/auth.js': r3AuthFix };
const R3_TC3: FileMap = {
  ...R3_TC2,
  'src/pricing.js': r3PricingStacked,
  'src/stacked-promo.js': r3StackedModule,
};
const R3_TC4: FileMap = { ...R3_TC3, 'src/monitor.js': r3Monitor };
const R3_TDESIRED: FileMap = { ...R3_T0, 'src/auth.js': r3AuthFix, 'src/monitor.js': r3Monitor };

function createR3InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: R3_BASE, message: 'chore: 初始化会员结算', parents: [], tree: R3_T0, lane: 0, date: '2026-12-01 09:00' }),
    seedCommit({
      sha: R3_C1,
      message: 'feat: 会员价计算',
      parents: [R3_BASE],
      tree: R3_TC1,
      lane: 0,
      date: '2026-12-03 10:20',
    }),
    seedCommit({
      sha: R3_C2,
      message: 'fix: 修复登录态过期',
      parents: [R3_C1],
      tree: R3_TC2,
      lane: 0,
      date: '2026-12-03 14:40',
    }),
    seedCommit({
      sha: R3_C3,
      message: 'feat: 优惠叠加规则',
      parents: [R3_C2],
      tree: R3_TC3,
      lane: 0,
      date: '2026-12-04 11:10',
    }),
    seedCommit({
      sha: R3_C4,
      message: 'chore: 接入性能监控',
      parents: [R3_C3],
      tree: R3_TC4,
      lane: 0,
      date: '2026-12-04 16:30',
    }),
  ];
  return buildScenarioState({
    caseId: 'r3',
    commits,
    headBranch: 'main',
    branches: { main: R3_C4, [R3_RELEASE]: R3_C4 },
    remote: { main: R3_C4 },
    origHead: null,
    reflog: [
      { sha: R3_C4, message: 'commit: chore: 接入性能监控' },
      { sha: R3_C3, message: 'commit: feat: 优惠叠加规则' },
      { sha: R3_C2, message: 'commit: fix: 修复登录态过期' },
      { sha: R3_C1, message: 'commit: feat: 会员价计算' },
      { sha: R3_BASE, message: 'commit (initial): chore: 初始化会员结算' },
    ],
  });
}

const r3: CaseDefinition = {
  id: 'r3',
  module: 'revert',
  code: 'R3',
  index: '06',
  title: '夹心回滚：撤掉首尾两个坏提交，中间的修复不能动',
  hook: '不连续的多个提交按从新到旧 revert；中间要保留的提交完全不用碰',
  summary:
    'v1.5 连发 4 个提交并推送：会员价、登录修复、优惠叠加、性能监控。现在首尾两个功能要撤、中间两个必须留。共享 main 只能追加历史，而 C1 和 C3 都改过 src/pricing.js，回滚顺序错一步就会冲突。',
  constraints: ['4 个提交均已推送', '只撤 C1 与 C3', 'C2 / C4 必须保留', 'main 受保护'],
  brief: [
    'v1.5 一口气连发了 4 个提交并推送到 origin/main：7c2e5a8 会员价计算、e3a7b16 登录态修复、4d8f1c9 优惠叠加规则、a7b3e92 接入性能监控。',
    '上线后会员价与优惠叠加都有问题，必须撤回；但登录态修复与性能监控是线上稳定的关键，必须保留。C1 与 C3 都改过 src/pricing.js，不能 reset 共享 main，也不能乱序 revert。',
  ],
  rules: [
    'main 受保护：不能 reset 改写历史，也不能强推，只能追加回滚提交。',
    'C1 与 C3 都修改了 src/pricing.js：多提交 revert 必须从新到旧（先 C3 再 C1），否则会冲突。',
  ],
  tags: ['revert 多提交', '--no-commit', '从新到旧'],
  duration: '约 10 分钟',
  difficulty: '进阶',
  accent: 'amber',
  workBranch: 'main',
  featureBranch: R3_RELEASE,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'bad-features-removed',
      label: '会员价与优惠叠加已撤回，HEAD 文件树等于「基础 + 登录修复 + 性能监控」',
      check: (s) => {
        const head = branchHead(s, 'main');
        return Boolean(head) && sameTree(treeOf(s, head), R3_TDESIRED);
      },
    },
    {
      id: 'history-appended',
      label: 'main 历史只增不减：C1–C4 仍在历史中，并新增了回滚提交',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head) return false;
        return head !== R3_C4 && isAncestor(s.commits, R3_C4, head) && isAncestor(s.commits, R3_C1, head);
      },
    },
    {
      id: 'pushed',
      label: 'origin/main 已同步到回滚后的 main',
      check: (s) => {
        const head = branchHead(s, 'main');
        if (!head || head === R3_C4) return false;
        return s.remoteRefs['refs/heads/main'] === head && s.refs['refs/remotes/origin/main'] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '要只撤回 C1（7c2e5a8）与 C3（4d8f1c9），保留中间的 C2 与后面的 C4，应该怎么做？',
    options: [
      {
        id: 'revert-old-first',
        title: '按从旧到新一次回滚两端',
        code: 'git revert --no-commit 7c2e5a8 4d8f1c9',
        correct: false,
        explain:
          'Git 按你书写的顺序逐个反向应用。先撤 C1 时，src/pricing.js 早已被 C3 改写，会立刻冲突失败。多提交 revert 必须从新到旧。',
      },
      {
        id: 'revert-new-first',
        title: '从新到旧回滚 C3 与 C1，合成一个回滚提交',
        code: 'git revert --no-commit 4d8f1c9 7c2e5a8',
        correct: true,
        explain:
          '对。先反向抵消 C3（撤掉叠加规则与 pricing.js 的第二次改动），再反向抵消 C1（撤掉会员价）；C2 与 C4 的改动根本不在撤销目标里，自然留下，最后提交并普通推送。',
      },
      {
        id: 'reset-force',
        title: 'reset 到 C1 之前，再强推 main',
        code: 'git reset --hard 1b6d9f3 && git push --force origin main',
        correct: false,
        explain:
          'reset 会把 C2 的登录修复与 C4 的监控一起抹掉，而且 main 受保护、强推会被直接拒绝。',
      },
    ],
    successNote: '方向正确：从新到旧 revert C3、C1 → 提交 → 普通推送。终端已解锁。',
  },
  hints: {
    l1: '指定多个提交时，Git 按书写顺序反向应用；被后来提交改过的文件，必须先撤后来的提交。中间要保留的 C2 与 C4 完全不用碰，更不要 reset 共享 main。',
    l2: [
      { text: '按从新到旧列出 C3 与 C1，先只暂存反向改动', command: 'git revert --no-commit 4d8f1c9 7c2e5a8' },
      { text: '把两个反向改动合成一个回滚提交', command: 'git commit -m "revert: 撤回会员价与优惠叠加"' },
      { text: '普通推送到共享 main', command: 'git push origin main' },
    ],
    l3: [
      { text: '① 看清顺序：a7b3e92（C4 监控）← 4d8f1c9（C3 叠加）← e3a7b16（C2 登录修复）← 7c2e5a8（C1 会员价）← 1b6d9f3。', command: 'git log --oneline -n 4' },
      { text: '② 先 C3 再 C1：4d8f1c9 在前、7c2e5a8 在后；参数会先全部解析，再依次反向应用到暂存区。', command: 'git revert --no-commit 4d8f1c9 7c2e5a8' },
      { text: '③ 检查暂存区：src/member-price.js 与 src/stacked-promo.js 应被删除，src/pricing.js 回到基础版，src/auth.js 的登录修复与 src/monitor.js 仍在。', command: 'git status' },
      { text: '④ 提交为一个回滚提交。', command: 'git commit -m "revert: 撤回会员价与优惠叠加"' },
      { text: '⑤ 普通推送到 origin/main。', command: 'git push origin main' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: '一次暂存，合成一个回滚提交',
      summary: '按从新到旧的顺序反向应用 C3、C1，把结果合成一个可审计的回滚提交，再普通推送。',
      steps: ['git revert --no-commit 4d8f1c9 7c2e5a8', 'git commit -m "revert: 撤回会员价与优惠叠加"', 'git push origin main'],
      note: '中间夹着的 C2 与 C4 不在撤销列表里，它们的改动不会被触碰。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '生成两个独立的回滚提交',
      summary: '不写 --no-commit，Git 会为 C3 与 C1 各生成一个 Revert 提交。',
      steps: ['git revert 4d8f1c9 7c2e5a8', 'git push origin main'],
      note: '最终文件树与验收结果完全一致；适合需要逐个提交审计回滚记录的场景。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '反序回滚，或 reset + 强推',
      summary: '先撤 C1 会撞上 C3 对 pricing.js 的后续改动而冲突；reset 共享 main 会连 C2、C4 一起丢掉，强推也会被保护分支拒绝。',
      steps: [
        'git revert --no-commit 7c2e5a8 4d8f1c9    ← 先撤旧提交，src/pricing.js 冲突，整条命令失败',
        'git reset --hard 1b6d9f3 && git push --force origin main    ← protected branch hook declined',
      ],
      note: '只 revert 其中一个坏提交也不够：C1 或 C3 的改动会残留，验收不会通过。',
    },
  ],
  takeaway: '回滚不连续的多个提交：按从新到旧列出，用 --no-commit 合成一个回滚提交；中间要保留的提交不用碰。',
  reportTitle: '首尾两个坏功能已撤回，登录修复与监控稳稳留下。',
  reportNote: '多提交 revert 的两个要点：顺序从新到旧，避免同一文件被后来提交改过后冲突；不需要回滚的提交不必出现在参数里。',
  initialState: createR3InitialState(),
};

export const REVERT_CASES: CaseDefinition[] = [r1, r2, r3];

/** 仅用于在类型层面确认 CaseId 与定义一致 */
export type RevertCaseId = Extract<CaseId, 'r1' | 'r2' | 'r3'>;
