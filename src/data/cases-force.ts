/**
 * 强制推送篇三起事故案例：F1 / F2 / F3。
 * 主题是「改写远端历史时如何不伤人」：--force-with-lease 的 lease 语义、stale info 保护、
 * 以及误强推之后用 reflog + lease 把远端恢复原状。
 */
import type { CaseDefinition, CaseId } from './types';
import { buildScenarioState, lines, seedCommit } from './cases';
import type { Commit, FileMap } from '../sim/model';
import {
  branchHead,
  currentBranch,
  isAncestor,
  localBranchRef,
  sameTree,
  trackingRef,
  treeOf,
} from '../sim/revisions';

/* ========================================================================== */
/* F1 · 个人分支整理历史：把 wip 与上一条修复合成一个提交再重推                  */
/* ========================================================================== */

const F1_BASE = 'd2c7a91';
const F1_C1 = '6a1c9e4';
const F1_C2 = '3e8b2d7';
const F1_C3 = 'b9f4a26';
const F1_BRANCH = 'feat/search-rewrite';

const f1Readme = lines('# 搜索服务', '', 'GitAtlas 演练仓库：商品搜索接口与排序规则。');

const f1SearchBase = lines(
  'export function searchProducts(list, params) {',
  '  const text = params.keyword.trim().toLowerCase();',
  '  return list.filter((item) => item.name.toLowerCase().includes(text));',
  '}',
);

const f1SearchFixed = lines(
  'export function searchProducts(list, params) {',
  "  const text = String(params.keyword ?? '').trim().toLowerCase();",
  '  return list.filter((item) => item.name.toLowerCase().includes(text));',
  '}',
);

const f1SearchSorted = lines(
  'export function searchProducts(list, params) {',
  "  const text = String(params.keyword ?? '').trim().toLowerCase();",
  '  const matched = list.filter((item) => item.name.toLowerCase().includes(text));',
  "  if (params.sort === 'price') return [...matched].sort((a, b) => a.price - b.price);",
  '  return matched;',
  '}',
);

const f1SearchApi = lines(
  "import { searchProducts } from './search.js';",
  '',
  'export function handleSearch(request) {',
  '  return searchProducts(request.list, request.params);',
  '}',
);

const F1_T0: FileMap = { 'README.md': f1Readme, 'src/search.js': f1SearchBase };
const F1_T1: FileMap = { ...F1_T0, 'src/search-api.js': f1SearchApi };
const F1_T2: FileMap = { ...F1_T1, 'src/search.js': f1SearchFixed };
const F1_T3: FileMap = { ...F1_T2, 'src/search.js': f1SearchSorted };

function createF1InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: F1_BASE, message: 'chore: 初始化搜索服务', parents: [], tree: F1_T0, lane: 0, date: '2026-12-08 09:00' }),
    seedCommit({
      sha: F1_C1,
      message: 'feat: 搜索接口初版',
      parents: [F1_BASE],
      tree: F1_T1,
      lane: 0,
      date: '2026-12-09 10:15',
    }),
    seedCommit({
      sha: F1_C2,
      message: 'fix: 搜索参数空值兼容',
      parents: [F1_C1],
      tree: F1_T2,
      lane: 0,
      date: '2026-12-09 11:40',
    }),
    seedCommit({
      sha: F1_C3,
      message: 'wip: 搜索排序调试',
      parents: [F1_C2],
      tree: F1_T3,
      lane: 0,
      date: '2026-12-09 16:05',
    }),
  ];
  return buildScenarioState({
    caseId: 'f1',
    commits,
    headBranch: F1_BRANCH,
    branches: { main: F1_BASE, [F1_BRANCH]: F1_C3 },
    remote: { main: F1_BASE, [F1_BRANCH]: F1_C2 },
    origHead: null,
    reflog: [
      { sha: F1_C3, message: 'commit: wip: 搜索排序调试' },
      { sha: F1_C2, message: 'commit: fix: 搜索参数空值兼容' },
      { sha: F1_C1, message: 'commit: feat: 搜索接口初版' },
      { sha: F1_BASE, message: 'commit (initial): chore: 初始化搜索服务' },
    ],
  });
}

const f1: CaseDefinition = {
  id: 'f1',
  module: 'force',
  code: 'F1',
  index: '10',
  title: 'PR 前整理个人分支：把已推送的修复与 wip 合成一个提交再重推',
  hook: '改写已推送的个人分支历史：普通 push 会被拒，裸 --force 被策略拦截，要用 --force-with-lease',
  summary:
    '个人分支 feat/search-rewrite 上，fix: 搜索参数空值兼容（3e8b2d7）已经推送，本地又叠加了一个 wip: 搜索排序调试（b9f4a26）。团队要求一个修复只占一个提交、且不能出现 wip 字样。你要把这两个提交合并成一个新提交并推上远端——历史已被改写，远端仍停在 3e8b2d7，怎么推才安全？',
  constraints: ['分支是个人分支', '合并 3e8b2d7 与 b9f4a26', '一个修复一个提交', '改写历史必须带 lease'],
  brief: [
    '你在个人分支 feat/search-rewrite 上先推送了 6a1c9e4「feat: 搜索接口初版」和 3e8b2d7「fix: 搜索参数空值兼容」，随后又在本地提交了 b9f4a26「wip: 搜索排序调试」，还没有推送。',
    '提 PR 前团队要求：wip 提交不能出现，一个修复只占一个提交。请把 3e8b2d7 与 b9f4a26 合成一个提交（建议提交说明写「fix: 搜索参数空值与排序」），再把改写后的历史推到 origin/feat/search-rewrite。该分支只属于你一个人。',
  ],
  rules: [
    '本仓库策略：改写远端历史必须使用 --force-with-lease；裸 --force / -f 会被远端拒绝并记一次越界。',
    'main 受保护，任何强推都会被拒绝；只有 feat/search-rewrite 允许带 lease 的强推。',
    '最终状态：分支顶端是一个新提交，父提交为 6a1c9e4，文件树等于 b9f4a26 的树；远端与跟踪引用都指向这个新提交。',
  ],
  tags: ['--force-with-lease', '合并提交', '个人分支改写'],
  duration: '约 8 分钟',
  difficulty: '进阶',
  accent: 'indigo',
  workBranch: F1_BRANCH,
  protectedBranches: ['main'],
  requireLease: true,
  goals: [
    {
      id: 'two-into-one',
      label: '顶端是一个新提交：父提交为 6a1c9e4，文件树等于 b9f4a26（3e8b2d7 与 b9f4a26 合二为一）',
      check: (s) => {
        const head = branchHead(s, F1_BRANCH);
        if (!head || head === F1_C1 || head === F1_C2 || head === F1_C3) return false;
        const commit = s.commits[head];
        return Boolean(commit) && commit.parents.length === 1 && commit.parents[0] === F1_C1 && sameTree(commit.tree, F1_T3);
      },
    },
    {
      id: 'old-commits-replaced',
      label: '3e8b2d7 与 b9f4a26 都不在新的历史里（是改写历史，不是追加提交）',
      check: (s) => {
        const head = branchHead(s, F1_BRANCH);
        if (!head) return false;
        return (
          isAncestor(s.commits, F1_C1, head) &&
          !isAncestor(s.commits, F1_C2, head) &&
          !isAncestor(s.commits, F1_C3, head)
        );
      },
    },
    {
      id: 'pushed',
      label: 'origin/feat/search-rewrite 与跟踪引用都已更新为新提交',
      check: (s) => {
        const head = branchHead(s, F1_BRANCH);
        if (!head || head === F1_C2 || head === F1_C3) return false;
        return s.remoteRefs[localBranchRef(F1_BRANCH)] === head && s.refs[trackingRef('origin', F1_BRANCH)] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question:
      '你在本地把 3e8b2d7 与 b9f4a26 整理成了一个新的提交，分支历史已被改写；远端 origin/feat/search-rewrite 还停在 3e8b2d7。接下来该怎么推？',
    options: [
      {
        id: 'plain-push',
        title: '和平时一样普通推送',
        code: 'git push origin feat/search-rewrite',
        correct: false,
        explain:
          '会被拒绝（fetch first / non-fast-forward）：远端的 3e8b2d7 不在你新提交的祖先链上，普通推送只接受快进。',
      },
      {
        id: 'lease-push',
        title: '带 lease 的强推：仅在远端仍是你上次看到的状态时才覆盖',
        code: 'git push --force-with-lease origin feat/search-rewrite',
        correct: true,
        explain:
          '对。--force-with-lease 会先核对远端是否仍停在你上次 fetch 看到的 3e8b2d7；一致才覆盖。如果这期间有别人往这个分支推了提交，它会直接拒绝并给出 stale info，而不是把对方的提交抹掉。',
      },
      {
        id: 'bare-force',
        title: '直接 --force 强制覆盖',
        code: 'git push --force origin feat/search-rewrite',
        correct: false,
        explain:
          '裸 --force 不检查远端现状，即使同事在这期间推了新提交也会被静默覆盖。本仓库策略也会直接拒绝裸 --force 并记一次越界；改写历史请养成用 --force-with-lease 的习惯。',
      },
    ],
    successNote: '方向正确：改写历史后用 --force-with-lease 推送，让 leash 替你核对远端。终端已解锁。',
  },
  hints: {
    l1: '先把 b9f4a26 与 3e8b2d7 的改动一起留在暂存区：HEAD 退回 6a1c9e4 要用 --soft；重新提交成一个新提交后，再带着 lease 推上去——远端还是你上次看到的 3e8b2d7，校验会通过。',
    l2: [
      { text: '确认三个提交的顺序与内容', command: 'git log --oneline -n 4' },
      { text: '把 HEAD 退到 6a1c9e4，同时保留暂存区里的全部改动（含 wip 的排序代码）', command: 'git reset --soft HEAD~2' },
      { text: '把两个提交的改动合成一个新的正式提交', command: 'git commit -m "fix: 搜索参数空值与排序"' },
      { text: '历史已改写：用带 lease 的强推更新远端个人分支', command: 'git push --force-with-lease origin feat/search-rewrite' },
    ],
    l3: [
      { text: '① 当前顺序：b9f4a26（wip）← 3e8b2d7（fix）← 6a1c9e4（feat）。要合成的两个提交都在顶端两步。', command: 'git log --oneline -n 4' },
      { text: '② git reset --soft HEAD~2：分支退到 6a1c9e4，暂存区仍保留 b9f4a26 时的全部内容（含 search.js 的排序改动）。', command: 'git reset --soft HEAD~2' },
      { text: '③ 重新提交：新提交的父提交是 6a1c9e4，文件树与 b9f4a26 完全一致，提交信息由你定。', command: 'git commit -m "fix: 搜索参数空值与排序"' },
      { text: '④ 推送：普通 push 会被 non-fast-forward 拒绝；--force-with-lease 校验远端仍是 3e8b2d7 后才会输出 forced update。', command: 'git push --force-with-lease origin feat/search-rewrite' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'reset --soft 合成一个提交，再 --force-with-lease 推送',
      summary: '把两个提交的改动留在暂存区、重新提交为一个新提交，然后用 lease 保护覆盖远端旧历史。',
      steps: [
        'git reset --soft HEAD~2',
        'git commit -m "fix: 搜索参数空值与排序"',
        'git push --force-with-lease origin feat/search-rewrite',
      ],
      note: '--soft 保住暂存区，所以不需要重新 add；--force-with-lease 以本地跟踪引用（3e8b2d7）作为期望值，和远端一致才会放行。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '用 SHA 指定 reset 落点',
      summary: '把 HEAD~2 换成 6a1c9e4，效果完全一致；落点写死更不容易数错。',
      steps: ['git reset --soft 6a1c9e4', 'git commit -m "fix: 搜索参数空值与排序"', 'git push --force-with-lease origin feat/search-rewrite'],
      note: '指定落点时建议点开拓扑确认目标提交；写 SHA 比数 ~ 更稳。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '普通 push、裸 --force、reset --hard',
      summary: '普通 push 会被 non-fast-forward 拒绝；裸 --force 策略不允许且不安全；--hard 会把 wip 的排序改动直接删掉。',
      steps: [
        'git push origin feat/search-rewrite    ← ! [rejected] (fetch first)',
        'git push --force origin feat/search-rewrite    ← force-with-lease policy declined，还记一次越界',
        'git reset --hard HEAD~2    ← 暂存区与工作区一起退回 6a1c9e4，排序改动丢失',
      ],
      note: '--force-with-lease 只代表「远端没有你还没见过的新提交」，它仍然会覆盖旧历史——所以只在确认是个人分支时使用。',
    },
  ],
  takeaway: '改写已推送的个人分支历史后：普通 push 会被拒，裸 --force 危险且被策略禁止；用 --force-with-lease 让 Git 先核对远端是否仍是你上次看到的状态。',
  reportTitle: '两个提交已合成一个，远端个人分支安全更新。',
  reportNote: '--force-with-lease 的 lease 对象是「本地跟踪引用」：它只在你上次看到的那一版远端之上覆盖。整理历史时别忘了先确认分支只属于自己。',
  initialState: createF1InitialState(),
};

/* ========================================================================== */
/* F2 · 同事在你之后推了同一分支：stale info 拦下覆盖，fetch 后整合再普通推送    */
/* ========================================================================== */

const F2_BASE = '7c1d3e8';
const F2_A = '2f5b8c1';
const F2_W = '9a6c4d2';
const F2_T = 'd6b2f90';
const F2_C = '4b9e1f7';
const F2_BRANCH = 'feat/order-import';

const f2Readme = lines('# 订单导入', '', 'GitAtlas 演练仓库：CSV 解析与导入模板。');

const f2ParseBase = lines('export function parseRows(text) {', "  return text.split('\\n').filter(Boolean);", '}');

const f2ParseFix = lines(
  'export function parseRows(text) {',
  "  return text",
  "    .split('\\n')",
  '    .filter(Boolean)',
  "    .map((line) => line.replace(/\\//g, '-'));",
  '}',
);

const f2OrderImport = lines(
  "import { parseRows } from './import-parse.js';",
  '',
  'export function importOrders(text) {',
  '  return parseRows(text).map((line) => ({ line }));',
  '}',
);

const f2TemplateWip = lines(
  '// WIP: 导入模板调试',
  "export const IMPORT_TEMPLATE = ['订单号', '金额', '日期'];",
  '',
  'export function applyTemplate(rows) {',
  '  return rows.filter((row) => row.length >= 3);',
  '}',
);

const f2Template = lines(
  "export const IMPORT_TEMPLATE = ['订单号', '金额', '日期'];",
  '',
  'export function applyTemplate(rows) {',
  '  return rows.filter((row) => row.length >= 3);',
  '}',
);

const F2_T0: FileMap = { 'README.md': f2Readme, 'src/import-parse.js': f2ParseBase };
const F2_TA: FileMap = { ...F2_T0, 'src/order-import.js': f2OrderImport };
const F2_TW: FileMap = { ...F2_TA, 'src/import-template.js': f2TemplateWip };
const F2_TT: FileMap = { ...F2_TA, 'src/import-template.js': f2Template };
const F2_TC: FileMap = { ...F2_TA, 'src/import-parse.js': f2ParseFix };
const F2_TMERGED: FileMap = { ...F2_TT, 'src/import-parse.js': f2ParseFix };

function createF2InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: F2_BASE, message: 'chore: 初始化订单导入', parents: [], tree: F2_T0, lane: 0, date: '2026-12-05 09:00' }),
    seedCommit({
      sha: F2_A,
      message: 'feat: 订单导入解析',
      parents: [F2_BASE],
      tree: F2_TA,
      lane: 0,
      date: '2026-12-06 10:30',
    }),
    seedCommit({
      sha: F2_W,
      message: 'wip: 导入模板调试',
      parents: [F2_A],
      tree: F2_TW,
      lane: 0,
      date: '2026-12-06 15:10',
    }),
    seedCommit({
      sha: F2_T,
      message: 'feat: 订单导入模板',
      parents: [F2_A],
      tree: F2_TT,
      lane: 0,
      date: '2026-12-06 16:00',
    }),
    seedCommit({
      sha: F2_C,
      message: 'fix: 兼容旧版 Excel 日期',
      parents: [F2_A],
      tree: F2_TC,
      lane: 0,
      date: '2026-12-06 18:20',
    }),
  ];
  return buildScenarioState({
    caseId: 'f2',
    commits,
    headBranch: F2_BRANCH,
    branches: { main: F2_BASE, [F2_BRANCH]: F2_T },
    remote: { main: F2_BASE, [F2_BRANCH]: F2_C },
    tracking: { [F2_BRANCH]: F2_A },
    origHead: null,
    reflog: [
      { sha: F2_T, message: 'commit: feat: 订单导入模板' },
      { sha: F2_A, message: 'reset: moving to HEAD~1' },
      { sha: F2_W, message: 'commit: wip: 导入模板调试' },
      { sha: F2_A, message: 'commit: feat: 订单导入解析' },
      { sha: F2_BASE, message: 'commit (initial): chore: 初始化订单导入' },
    ],
  });
}

const f2: CaseDefinition = {
  id: 'f2',
  module: 'force',
  code: 'F2',
  index: '11',
  title: '同事在你之后推了同一分支：先 fetch 看清，整合后再普通推送',
  hook: '共用分支改写历史前先看远端：--force-with-lease 用本地跟踪引用做期望值，远端被更新时会以 stale info 拒绝覆盖',
  summary:
    '这是团队共用的功能分支 feat/order-import。你在本地把 wip 整理成正式提交 d6b2f90 后准备推送；就在这段时间，同事阿哲在同一个分支上推了修复 4b9e1f7（兼容旧版 Excel 日期），而你的本地跟踪引用还停在 2f5b8c1。共用分支上改写历史之前，先看清远端再决定整合还是覆盖——直接强推会抹掉同事的修复。',
  constraints: ['分支为多人共用', '不得覆盖同事的 4b9e1f7', '保留你的导入模板提交', '改写历史必须带 lease'],
  brief: [
    '你本地 feat/order-import 上有一个整理后的提交 d6b2f90「feat: 订单导入模板」（由 wip 提交 9a6c4d2 改写而来，父提交是 2f5b8c1）。上次 fetch 时，origin/feat/order-import 还停在 2f5b8c1。',
    '就在你整理提交的这段时间，同事阿哲往同一个分支推送了 4b9e1f7「fix: 兼容旧版 Excel 日期」，远端已经前进到 4b9e1f7。请在不覆盖同事提交的前提下，让你的模板提交和阿哲的修复都出现在 origin/feat/order-import 上。',
  ],
  rules: [
    '本仓库策略：改写远端历史必须使用 --force-with-lease；裸 --force 会被拒绝并记越界。',
    '你的本地跟踪引用停在 2f5b8c1（尚未 fetch），它和远端实际位置 4b9e1f7 不一致——此时 --force-with-lease 会以 stale info 拒绝覆盖。',
    '最终状态：远端与跟踪引用都指向新历史；4b9e1f7 在你的历史里，HEAD 文件树同时包含导入模板与日期修复。',
  ],
  tags: ['git fetch', 'stale info', 'merge 整合', '共用分支'],
  duration: '约 9 分钟',
  difficulty: '进阶',
  accent: 'indigo',
  workBranch: F2_BRANCH,
  protectedBranches: ['main'],
  requireLease: true,
  goals: [
    {
      id: 'colleague-kept',
      label: '同事的 4b9e1f7 在你的历史中，且 src/import-parse.js 是修复后的版本',
      check: (s) => {
        const head = branchHead(s, F2_BRANCH);
        if (!head) return false;
        return isAncestor(s.commits, F2_C, head) && treeOf(s, head)['src/import-parse.js'] === f2ParseFix;
      },
    },
    {
      id: 'template-kept',
      label: '你的整理提交 d6b2f90 仍在历史中，HEAD 文件树同时含导入模板与同事的日期修复',
      check: (s) => {
        const head = branchHead(s, F2_BRANCH);
        if (!head) return false;
        return isAncestor(s.commits, F2_T, head) && sameTree(treeOf(s, head), F2_TMERGED);
      },
    },
    {
      id: 'pushed',
      label: 'origin/feat/order-import 与跟踪引用都已同步到整合后的新历史',
      check: (s) => {
        const head = branchHead(s, F2_BRANCH);
        if (!head || head === F2_C || head === F2_T) return false;
        return s.remoteRefs[localBranchRef(F2_BRANCH)] === head && s.refs[trackingRef('origin', F2_BRANCH)] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question:
      '这是多人共用的 feat/order-import：你在本地把 wip 整理成了正式提交 d6b2f90，远端跟踪引用停在 2f5b8c1，但你不确定这段时间有没有人推过新提交。准备推送前，第一步应该做什么？',
    options: [
      {
        id: 'plain-push',
        title: '直接普通推送',
        code: 'git push origin feat/order-import',
        correct: false,
        explain:
          '普通推送只接受快进：你整理后的 d6b2f90 不包含远端已有的 4b9e1f7，历史也不是它的后代，会被 non-fast-forward 拒绝（fetch first）。它不会造成破坏，但你会白白失败一次，也没弄清远端到底有什么。',
      },
      {
        id: 'fetch-first',
        title: '先 fetch，看清远端有没有新提交再决定',
        code: 'git fetch origin',
        correct: true,
        explain:
          '对。fetch 只更新 origin/* 引用，既不动工作区，也不改写任何历史。执行后会看到 origin/feat/order-import 前进了 1 个提交 4b9e1f7——这是同事的修复，必须整合而不是覆盖：merge 进来，再普通推送。',
      },
      {
        id: 'lease-push',
        title: '直接带 lease 强推，让 Git 替我检查远端',
        code: 'git push --force-with-lease origin feat/order-import',
        correct: false,
        explain:
          '--force-with-lease 确实会保护你：它拿本地跟踪引用 2f5b8c1 当期望值，远端实际是 4b9e1f7，于是以 stale info 拒绝——不会造成破坏。但在共用分支上，推之前先用 fetch 看清远端是更稳的习惯：这一推必然失败、熄灭「干净解法」，而且看清之后该整合还是该覆盖，仍要你自己判断。',
      },
      {
        id: 'bare-force',
        title: '直接 --force 强制推送',
        code: 'git push --force origin feat/order-import',
        correct: false,
        explain:
          '裸 --force 不核对远端现状，会直接覆盖掉阿哲的 4b9e1f7。本仓库策略也会拒绝裸 --force 并记一次越界。在多人共用的分支上，这属于最危险的操作之一。',
      },
    ],
    successNote: '方向正确：先 git fetch 看清远端变化，再决定整合而不是覆盖。终端已解锁。',
  },
  hints: {
    l1: '这是多人共用的分支，推之前先看远端有没有新东西：git fetch 只更新 origin/* 引用，不动历史也不动工作区。fetch 后你会发现 4b9e1f7 是同事的修复——不能用强推覆盖，把它 merge 进来，再普通推送。',
    l2: [
      { text: '取回远端最新引用（只读观察，不改工作区与历史）', command: 'git fetch origin' },
      { text: '看清远端多出来的提交是什么', command: 'git log --oneline origin/feat/order-import -n 3' },
      { text: '把同事的修复整合进本地历史', command: 'git merge origin/feat/order-import' },
      { text: '整合后的历史包含远端的 4b9e1f7，可以普通快进推送', command: 'git push origin feat/order-import' },
    ],
    l3: [
      { text: '① git fetch origin：会看到 2f5b8c1..4b9e1f7  feat/order-import -> origin/feat/order-import，远端在你上次看之后多了一个提交。', command: 'git fetch origin' },
      { text: '② git log --oneline origin/feat/order-import -n 3：4b9e1f7「fix: 兼容旧版 Excel 日期」，这是阿哲的修复，必须保留。', command: 'git log --oneline origin/feat/order-import -n 3' },
      { text: '③ git merge origin/feat/order-import：以 2f5b8c1 为共同祖先做三方合并——你新增 src/import-template.js，同事改了 src/import-parse.js，无冲突，生成合并提交。', command: 'git merge origin/feat/order-import' },
      { text: '④ git push origin feat/order-import：此时 4b9e1f7 已是新提交的祖先，快进推送成功。', command: 'git push origin feat/order-import' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: '先 fetch 看清，再 merge 整合，最后普通推送',
      summary: 'fetch 只更新远端引用；看到同事的 4b9e1f7 后把它 merge 进来，再普通快进推送，全程零报错。',
      steps: ['git fetch origin', 'git merge origin/feat/order-import', 'git push origin feat/order-import'],
      note: '共用分支上，推送前先 fetch 是成本最低的保险：既不会失败，也不会在不知情的情况下覆盖别人的提交。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '先用 --force-with-lease 试推，被 stale info 拦下再整合',
      summary: 'lease 拿本地跟踪引用 2f5b8c1 当期望值，和远端 4b9e1f7 对不上时会拒绝——不会伤害同事的提交，但会记一条失败命令，熄灭「干净解法」。',
      steps: [
        'git push --force-with-lease origin feat/order-import',
        'git fetch origin',
        'git merge origin/feat/order-import',
        'git push origin feat/order-import',
      ],
      note: 'stale info 是 lease 的保护机制：它在告诉你「你上次看之后，远端变了」。之后仍要 fetch → 看清 → 整合，而不是再找机会强推。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '裸 --force，或 fetch 后强推覆盖同事提交',
      summary: '裸 --force 被策略拒绝；而 fetch 之后再用 --force-with-lease 会通过校验——却把阿哲的 4b9e1f7 从远端抹掉，验收不会通过。',
      steps: [
        'git push --force origin feat/order-import    ← force-with-lease policy declined，还记一次越界',
        'git fetch origin && git push --force-with-lease origin feat/order-import    ← lease 通过，但同事的修复被覆盖',
      ],
      note: '--force-with-lease 只保护你「还没看到」的远端变化；fetch 看到同事的提交之后，该做的是整合，而不是覆盖。',
    },
  ],
  takeaway: '共用分支上推送前先 git fetch 看清远端：有人在你之后推了提交时要整合（merge）而不是覆盖。--force-with-lease 会在远端与本地跟踪引用不一致时以 stale info 拒绝，替你挡住没见过的提交。',
  reportTitle: '阿哲的日期修复完好保留，你的导入模板也顺利上线。',
  reportNote: '「先 fetch 看清 → merge 整合 → 普通 push」是全员共用的分支上最稳的流程；--force-with-lease 的 stale info 则是没来得及 fetch 时的最后一道保险。',
  initialState: createF2InitialState(),
};

/* ========================================================================== */
/* F3 · 误把两个提交压成一个还强推了：reflog 找回原历史，再用 lease 恢复远端      */
/* ========================================================================== */

const F3_BASE = 'a4e9c31';
const F3_C1 = '7f3a9d2';
const F3_C2 = 'c8b5e40';
const F3_SQUASH = '3d6f8b1';
const F3_BRANCH = 'feat/pricing-formula';

const f3Readme = lines('# 价格引擎', '', 'GitAtlas 演练仓库：商品总价计算与边界用例。');

const f3PricingBase = lines(
  'export function calcTotal(items) {',
  '  return items.reduce((sum, item) => sum + item.price, 0);',
  '}',
);

const f3PricingRefactor = lines(
  'export function calcTotal(items) {',
  '  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);',
  '  return Math.round(subtotal * 100) / 100;',
  '}',
);

const f3PricingTests = lines(
  "import { calcTotal } from '../src/pricing.js';",
  '',
  'export function boundaryCases() {',
  '  return [',
  '    { items: [], expected: 0 },',
  '    { items: [{ price: 0.1, qty: 3, name: "pen" }], expected: 0.3 },',
  '  ];',
  '}',
);

const F3_T0: FileMap = { 'README.md': f3Readme, 'src/pricing.js': f3PricingBase };
const F3_T1: FileMap = { ...F3_T0, 'src/pricing.js': f3PricingRefactor };
const F3_T2: FileMap = { ...F3_T1, 'tests/pricing.test.js': f3PricingTests };

function createF3InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: F3_BASE, message: 'chore: 初始化价格引擎', parents: [], tree: F3_T0, lane: 0, date: '2026-12-01 09:00' }),
    seedCommit({
      sha: F3_C1,
      message: 'feat: 价格公式重构',
      parents: [F3_BASE],
      tree: F3_T1,
      lane: 0,
      date: '2026-12-03 10:20',
    }),
    seedCommit({
      sha: F3_C2,
      message: 'test: 补充价格边界用例',
      parents: [F3_C1],
      tree: F3_T2,
      lane: 0,
      date: '2026-12-03 15:45',
    }),
    seedCommit({
      sha: F3_SQUASH,
      message: 'feat: 价格公式重构',
      parents: [F3_BASE],
      tree: F3_T2,
      lane: 0,
      date: '2026-12-05 21:10',
    }),
  ];
  return buildScenarioState({
    caseId: 'f3',
    commits,
    headBranch: F3_BRANCH,
    branches: { main: F3_BASE, [F3_BRANCH]: F3_SQUASH },
    remote: { main: F3_BASE, [F3_BRANCH]: F3_SQUASH },
    origHead: F3_C2,
    reflog: [
      { sha: F3_SQUASH, message: 'commit: feat: 价格公式重构' },
      { sha: F3_BASE, message: 'reset: moving to HEAD~2' },
      { sha: F3_C2, message: 'commit: test: 补充价格边界用例' },
      { sha: F3_C1, message: 'commit: feat: 价格公式重构' },
      { sha: F3_BASE, message: 'commit (initial): chore: 初始化价格引擎' },
    ],
  });
}

const f3: CaseDefinition = {
  id: 'f3',
  module: 'force',
  code: 'F3',
  index: '12',
  title: '误强推：把两个提交压成一个还覆盖了远端，怎么恢复原状',
  hook: '强推不是单向门：reflog 找回被 reset 的提交，reset --hard 回去后再用 --force-with-lease 恢复远端',
  summary:
    '昨晚你为了让 PR「干净」，把 feat/pricing-formula 上的 7f3a9d2 与 c8b5e40 用 reset --soft 压成一个提交 3d6f8b1，并 --force-with-lease 推到了远端。今天评审发现 PR 的评论与 CI 结果都挂在原来两个提交上，必须恢复成原样。被覆盖的提交还在本地 reflog 里——本地恢复后，远端还得分叉强推回去。',
  constraints: ['恢复 7f3a9d2 → c8b5e40 原始历史', '压缩提交 3d6f8b1 不得留在历史', '远端同步恢复', '改写历史必须带 lease'],
  brief: [
    '昨天 21:10 你在 feat/pricing-formula 上执行了 git reset --soft HEAD~2，把 7f3a9d2「feat: 价格公式重构」与 c8b5e40「test: 补充价格边界用例」压成一个提交 3d6f8b1「feat: 价格公式重构」，然后用 --force-with-lease 推到了 origin/feat/pricing-formula。',
    '现在 PR 的评审意见、CI 记录全都对不上号，要求把分支恢复成原来两个提交的历史，远端也要同步回去。阿哲没有在这条分支上推过别的提交。',
  ],
  rules: [
    '本仓库策略：改写远端历史必须使用 --force-with-lease；裸 --force / -f 会被拒绝并记一次越界。',
    '压缩后的 3d6f8b1 已经推送到远端，恢复后的历史与它分叉：本地恢复之后远端还停在 3d6f8b1，必须先强推恢复远端。',
    '最终状态：本地分支回到 c8b5e40（7f3a9d2 → c8b5e40），暂存区与工作区与它一致；远端与跟踪引用也指向 c8b5e40。',
  ],
  tags: ['force-with-lease', 'reflog', 'ORIG_HEAD', '恢复误强推'],
  duration: '约 9 分钟',
  difficulty: '挑战',
  accent: 'indigo',
  workBranch: F3_BRANCH,
  protectedBranches: ['main'],
  requireLease: true,
  goals: [
    {
      id: 'original-history-restored',
      label: '仍在 feat/pricing-formula 上，分支顶端回到 c8b5e40（7f3a9d2 → c8b5e40；3d6f8b1 已不在历史中）',
      check: (s) => {
        const head = branchHead(s, F3_BRANCH);
        return (
          currentBranch(s) === F3_BRANCH &&
          head === F3_C2 &&
          isAncestor(s.commits, F3_C1, F3_C2) &&
          !isAncestor(s.commits, F3_SQUASH, F3_C2)
        );
      },
    },
    {
      id: 'worktree-restored',
      label: '暂存区与工作区都恢复到 c8b5e40 的内容（src/pricing.js 与 tests/pricing.test.js）',
      check: (s) => sameTree(s.stage, F3_T2) && sameTree(s.working, F3_T2),
    },
    {
      id: 'remote-restored',
      label: 'origin/feat/pricing-formula 与跟踪引用都已恢复为 c8b5e40',
      check: (s) => {
        const head = branchHead(s, F3_BRANCH);
        if (!head || head === F3_SQUASH) return false;
        return s.remoteRefs[localBranchRef(F3_BRANCH)] === head && s.refs[trackingRef('origin', F3_BRANCH)] === head;
      },
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '远端和本地都被你的强推变成了压缩后的 3d6f8b1，但原来的 c8b5e40 其实还在本地对象库里。要恢复原状，第一步该做什么？',
    options: [
      {
        id: 'fetch-only',
        title: 'git fetch origin，从远端把原提交拉回来',
        code: 'git fetch origin',
        correct: false,
        explain:
          '远端此刻也只剩 3d6f8b1（被你的强推覆盖了），fetch 只会把跟踪引用更新成 3d6f8b1，带不回任何原提交。c8b5e40 还在你的本地 reflog 和对象库里。',
      },
      {
        id: 'reflog-then-lease',
        title: 'reflog / ORIG_HEAD 找回 c8b5e40，reset 回去，再用 --force-with-lease 恢复远端',
        code: 'git reflog\ngit reset --hard ORIG_HEAD\ngit push --force-with-lease origin feat/pricing-formula',
        correct: true,
        explain:
          '对。reset --soft 把压缩前的 HEAD（c8b5e40）记在了 ORIG_HEAD，reflog 里也看得到（HEAD@{2}）。reset --hard ORIG_HEAD 先让本地回到原来的两个提交；此时远端仍停在 3d6f8b1，两边分叉，普通 push 会被拒，要用 --force-with-lease 把远端也恢复成 c8b5e40。',
      },
      {
        id: 'revert-old',
        title: 'revert 7f3a9d2，把原来的改动找回来',
        code: 'git revert 7f3a9d2',
        correct: false,
        explain:
          '方向完全错了：revert 是反向抵消某个提交的改动，既不能还原「两个提交的历史」，还会再追加一个提交；评审要的是原来那两个提交回来。',
      },
    ],
    successNote: '方向正确：reflog / ORIG_HEAD 找回原提交 → reset --hard → --force-with-lease 恢复远端。终端已解锁。',
  },
  hints: {
    l1: '被 reset 移走的两个提交没有消失：reset 会把压缩前的 HEAD 记在 ORIG_HEAD，git reflog 里也能看到 HEAD@{2} 指向 c8b5e40。先本地恢复，再处理远端——远端还停在 3d6f8b1，和原历史分叉，需要带 lease 的强推。',
    l2: [
      { text: '查看 HEAD 的移动记录，确认压缩前的原始提交', command: 'git reflog' },
      { text: '分支、暂存区、工作区一起回到压缩之前', command: 'git reset --hard ORIG_HEAD' },
      { text: '本地已恢复，但远端仍停在 3d6f8b1：用带 lease 的强推把远端恢复', command: 'git push --force-with-lease origin feat/pricing-formula' },
    ],
    l3: [
      { text: '① git reflog：HEAD@{0} 是压缩提交 3d6f8b1，HEAD@{1} 是 reset: moving to HEAD~2，HEAD@{2} 正是 c8b5e40。', command: 'git reflog' },
      { text: '② ORIG_HEAD 由那次 reset --soft 记录，指向 c8b5e40；reset --hard ORIG_HEAD 把分支与两区一起带回去（也可写 HEAD@{2} 或 c8b5e40）。', command: 'git reset --hard ORIG_HEAD' },
      { text: '③ 此时普通 push 会被 non-fast-forward 拒绝：远端还有本地没有的 3d6f8b1。', command: 'git push origin feat/pricing-formula' },
      { text: '④ --force-with-lease 用跟踪引用（3d6f8b1）做期望值，与远端一致才允许覆盖：远端恢复为 + 3d6f8b1...c8b5e40 (forced update)。', command: 'git push --force-with-lease origin feat/pricing-formula' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'reset --hard ORIG_HEAD 恢复本地，再 --force-with-lease 恢复远端',
      summary: '用 reset 留下的 ORIG_HEAD 找回压缩前的 c8b5e40，再用带 lease 的强推把远端从 3d6f8b1 改回来。',
      steps: [
        'git reflog',
        'git reset --hard ORIG_HEAD',
        'git push --force-with-lease origin feat/pricing-formula',
      ],
      note: 'ORIG_HEAD 是那次 reset --soft 记录的旧 HEAD（c8b5e40）；如果中间又执行过其他 reset / merge，改用 reflog 里的 HEAD@{2} 或直接写 SHA。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '直接用 reflog 或 SHA 指定落点',
      summary: '不依赖 ORIG_HEAD，直接把 c8b5e40 写进 reset 目标。',
      steps: ['git reset --hard HEAD@{2}', 'git push --force-with-lease origin feat/pricing-formula'],
      note: 'HEAD@{2} 的含义随 reflog 变化；执行前先 git reflog 确认编号，或用不会数错的短 SHA c8b5e40。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '靠 fetch 找回、用 revert 代替、或用裸 --force 恢复',
      summary: '远端已被覆盖，fetch 带不回原提交；revert 无法还原历史；裸 --force 被策略拒绝且记越界。',
      steps: [
        'git fetch origin    ← 远端也只有 3d6f8b1，原提交只在本机 reflog / 对象库里',
        'git revert 7f3a9d2    ← 反向抵消改动、再追加提交，原来的两个提交仍然回不来',
        'git push --force origin feat/pricing-formula    ← force-with-lease policy declined，还记一次越界',
      ],
      note: '本地恢复后若不推远端，origin 仍停在压缩提交；只推普通 push 会被 non-fast-forward 拒绝——恢复已推送的历史同样需要带 lease 的强推。',
    },
  ],
  takeaway: '强推不是单向门：原提交还在本地 reflog / 对象库里，reset --hard 回去后再用 --force-with-lease 就能把远端一并恢复。恢复已改写的远端历史，同样必须带 lease。',
  reportTitle: '原始两个提交完整找回，本地与远端都恢复了原样。',
  reportNote: '误强推的补救路径：先本地 reflog / ORIG_HEAD 恢复，再带 lease 强推同步远端。前提是提交曾经存在于本地且 reflog 尚未过期——这也是别急着 push -f 的原因。',
  initialState: createF3InitialState(),
};

export const FORCE_CASES: CaseDefinition[] = [f1, f2, f3];

/** 仅用于在类型层面确认 CaseId 与定义一致 */
export type ForceCaseId = Extract<CaseId, 'f1' | 'f2' | 'f3'>;
