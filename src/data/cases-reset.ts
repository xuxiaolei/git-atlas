/**
 * 重置篇三起事故案例：S1 / S2 / S3。
 * 主题是「用 reset 管理本地历史」：--soft / --mixed / --hard 三种模式的分界线，
 * 以及 reset 之后的两种后悔药 —— reflog 与 ORIG_HEAD。
 */
import type { CaseDefinition, CaseId } from './types';
import { buildScenarioState, lines, seedCommit } from './cases';
import type { Commit, FileMap } from '../sim/model';
import { branchHead, currentBranch, sameTree } from '../sim/revisions';

/* ========================================================================== */
/* S1 · 手滑提交了 WIP：撤回提交但改动必须留在暂存区                             */
/* ========================================================================== */

const S1_BASE = '5a0e3c7';
const S1_C1 = '9d4c2b8';
const S1_C2 = 'e8a6f13';
const S1_BRANCH = 'feat/profile-edit';

const s1Readme = lines('# 个人中心', '', 'GitAtlas 演练仓库：个人资料表单与头像裁剪。');

const s1ProfileBase = lines('export function displayName(user) {', '  return user.nickname || user.name;', '}');

const s1ProfileForm = lines(
  'export function validateProfile(form) {',
  "  return Boolean(form.name && form.name.trim().length >= 2);",
  '}',
);

const s1AvatarCrop = lines(
  '// WIP: 头像裁剪试验，尚未接入页面',
  'export function cropAvatar(file, size) {',
  '  return { file, size };',
  '}',
);

const S1_T0: FileMap = { 'README.md': s1Readme, 'src/profile.js': s1ProfileBase };
const S1_T1: FileMap = { ...S1_T0, 'src/profile-form.js': s1ProfileForm };
const S1_T2: FileMap = { ...S1_T1, 'src/avatar-crop.js': s1AvatarCrop };

function createS1InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: S1_BASE, message: 'chore: 初始化个人中心', parents: [], tree: S1_T0, lane: 0, date: '2026-12-08 09:20' }),
    seedCommit({
      sha: S1_C1,
      message: 'feat: 个人资料表单',
      parents: [S1_BASE],
      tree: S1_T1,
      lane: 0,
      date: '2026-12-09 14:10',
    }),
    seedCommit({
      sha: S1_C2,
      message: 'wip: 头像裁剪试验',
      parents: [S1_C1],
      tree: S1_T2,
      lane: 0,
      date: '2026-12-09 17:35',
    }),
  ];
  return buildScenarioState({
    caseId: 's1',
    commits,
    headBranch: S1_BRANCH,
    branches: { [S1_BRANCH]: S1_C2 },
    origHead: null,
    reflog: [
      { sha: S1_C2, message: 'commit: wip: 头像裁剪试验' },
      { sha: S1_C1, message: 'commit: feat: 个人资料表单' },
      { sha: S1_BASE, message: 'commit (initial): chore: 初始化个人中心' },
    ],
  });
}

const s1: CaseDefinition = {
  id: 's1',
  module: 'reset',
  code: 'S1',
  index: '07',
  title: '手滑提交了 WIP：撤回提交，改动必须原样留在暂存区',
  hook: '--soft / --mixed / --hard 的分界线：HEAD、暂存区、工作区各退到哪一步',
  summary:
    '个人分支 feat/profile-edit 上刚把试验代码以 wip: 提交了 e8a6f13，团队规定 WIP 提交不能进 PR。分支只在本地、没有推送，你要把这次提交从历史里撤回，但试验代码必须完整保留——而且要继续留在暂存区。选错 reset 模式，改动不是掉回工作区就是直接消失。',
  constraints: ['分支尚未推送', '撤回 wip 提交 e8a6f13', '改动保留在暂存区', '不能改写已推送历史'],
  brief: [
    '你在本地分支 feat/profile-edit 上开发个人资料页：先提交了 9d4c2b8「feat: 个人资料表单」，随后顺手把还没做完的头像裁剪试验以 e8a6f13「wip: 头像裁剪试验」也提交了。',
    '团队约定 WIP 提交不能进入 PR。现在请把 e8a6f13 从分支历史里撤回（分支顶端回到 9d4c2b8），但新增的 src/avatar-crop.js 要完整保留在暂存区，等你改完再和后续改动一起提交。分支只在本地，还没推送。',
  ],
  rules: [
    'feat/profile-edit 只在本地：可以安全地用 reset 改写它自己的历史，不涉及远端。',
    '最终状态：HEAD 指向 9d4c2b8；暂存区与工作区都仍包含 e8a6f13 的改动（src/avatar-crop.js）。',
  ],
  tags: ['reset --soft', '暂存区', '未推送历史'],
  duration: '约 6 分钟',
  difficulty: '入门',
  accent: 'blue',
  workBranch: S1_BRANCH,
  protectedBranches: [],
  goals: [
    {
      id: 'wip-commit-undone',
      label: '仍在 feat/profile-edit 分支上，分支顶端回到 9d4c2b8（e8a6f13 已不在历史中）',
      check: (s) => currentBranch(s) === S1_BRANCH && branchHead(s, S1_BRANCH) === S1_C1,
    },
    {
      id: 'staged-kept',
      label: 'WIP 的全部改动仍保留在暂存区（staged，等待下一次提交）',
      check: (s) => sameTree(s.stage, S1_T2),
    },
    {
      id: 'worktree-kept',
      label: '工作区也保持原样（src/avatar-crop.js 的内容与 e8a6f13 一致）',
      check: (s) => sameTree(s.working, S1_T2),
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '要把 wip 提交 e8a6f13 撤回，同时让它的改动留在暂存区，应该用哪一种 reset？',
    options: [
      {
        id: 'reset-mixed',
        title: '默认模式，只重置暂存区',
        code: 'git reset HEAD~1',
        correct: false,
        explain:
          '不加选项就是 --mixed：HEAD 退回 9d4c2b8，暂存区也被重置到 9d4c2b8，改动退回工作区、变成未暂存。还要再执行一次 git add -A 才能回到暂存区，不是一步到位。',
      },
      {
        id: 'reset-soft',
        title: '只移动 HEAD，暂存区与工作区原样保留',
        code: 'git reset --soft HEAD~1',
        correct: true,
        explain:
          '对。--soft 只把分支指针退到 9d4c2b8，暂存区和工作区一个字节都不碰：e8a6f13 的改动因此全部留在暂存区，git status 会显示 Changes to be committed。',
      },
      {
        id: 'reset-hard',
        title: 'HEAD、暂存区、工作区一起回到上一个提交',
        code: 'git reset --hard HEAD~1',
        correct: false,
        explain:
          '最危险的一种：--hard 连工作区也一起重置到 9d4c2b8，src/avatar-crop.js 直接消失。reflog 只能找回提交，救不回从未提交的工作区改动。',
      },
    ],
    successNote: '方向正确：--soft 只移动 HEAD，改动全部留在暂存区。终端已解锁。',
  },
  hints: {
    l1: 'reset 的三种模式分别决定「暂存区」和「工作区」要不要跟着动。你只希望分支指针后退，另外两区保持原样——找那个只动 HEAD 的选项。',
    l2: [
      { text: '先确认当前残留的改动在哪里', command: 'git status' },
      { text: '只移动 HEAD 到上一个提交，暂存区与工作区保持原样', command: 'git reset --soft HEAD~1' },
      { text: '复查：分支顶端已回到 9d4c2b8，src/avatar-crop.js 仍是待提交的新文件', command: 'git status' },
    ],
    l3: [
      { text: '① git status 会看到工作区是干净的，wip 改动都在 e8a6f13 这个提交里。', command: 'git status' },
      { text: '② --soft 只把 feat/profile-edit 指针退到 HEAD~1（即 9d4c2b8），暂存区保留原来的内容。', command: 'git reset --soft HEAD~1' },
      { text: '③ 复查：Changes to be committed 中出现 new file: src/avatar-crop.js，说明改动已在暂存区等你继续完善。', command: 'git status' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'reset --soft 撤回提交，改动留在暂存区',
      summary: '只回退分支指针 HEAD~1，暂存区与工作区原样保留，wip 改动继续待在暂存区。',
      steps: ['git status', 'git reset --soft HEAD~1', 'git status'],
      note: '--soft 的使用场景：合并提交、拆分提交、暂存后重新整理。它只改 HEAD，不会动你的文件。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '用提交 SHA 代替 HEAD~1',
      summary: '直接用短 SHA 指定落点，效果与 HEAD~1 完全一致。',
      steps: ['git reset --soft 9d4c2b8', 'git status'],
      note: '写 SHA 更不容易数错相对位置，尤其适合提交很多、还在分支中段的情况。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '用默认 --mixed 或 --hard 撤回',
      summary: '--mixed 会把改动退回工作区未暂存，不满足「保留在暂存区」；--hard 直接删掉整个文件，未提交内容无法恢复。',
      steps: [
        'git reset --hard HEAD~1    ← src/avatar-crop.js 直接消失，reflog 也救不回工作区',
        'git reset HEAD~1           ← 改动退回工作区且未暂存，还需 git add -A 才能再进暂存区',
      ],
      note: '记住分界：--soft 只动 HEAD；--mixed 动 HEAD + 暂存区；--hard 连工作区一起动。',
    },
  ],
  takeaway: 'reset 三种模式的分界线是暂存区与工作区：--soft 只移动 HEAD，--mixed 同时重置暂存区，--hard 连工作区一起抹掉。想保留改动，绝不能用 --hard。',
  reportTitle: 'wip 提交已撤回，试验代码安然留在暂存区。',
  reportNote: '--soft 只后退分支指针，index 与工作区不受影响；这正是「撤销最近一次提交但保留改动」的标准手法。',
  initialState: createS1InitialState(),
};

/* ========================================================================== */
/* S2 · reset --hard 误删三个本地提交：用 reflog 找回来                        */
/* ========================================================================== */

const S2_BASE = '4c7e1a9';
const S2_C1 = 'a3f8d26';
const S2_C2 = '5b9c7e4';
const S2_C3 = '2d6a8f1';

const s2Readme = lines('# 订单导出', '', 'GitAtlas 演练仓库：订单导出任务与金额汇总。');

const s2ExportBase = lines(
  'export function createExportTask(orders) {',
  '  return { count: orders.length, rows: orders };',
  '}',
);

const s2ExportQueue = lines(
  'export function enqueue(task) {',
  "  return { ...task, status: 'queued' };",
  '}',
);

const s2ExportPrecision = lines(
  'export function createExportTask(orders) {',
  '  const total = orders.reduce((sum, item) => sum + item.amount, 0);',
  '  return {',
  '    count: orders.length,',
  '    rows: orders,',
  '    total: Math.round(total * 100) / 100,',
  '  };',
  '}',
);

const s2ExportSummary = lines(
  'export function summarize(task) {',
  '  return `共 ${task.count} 条订单，合计 ${task.total} 元`;',
  '}',
);

const S2_T0: FileMap = { 'README.md': s2Readme, 'src/export.js': s2ExportBase };
const S2_T1: FileMap = { ...S2_T0, 'src/export-queue.js': s2ExportQueue };
const S2_T2: FileMap = { ...S2_T1, 'src/export.js': s2ExportPrecision };
const S2_T3: FileMap = { ...S2_T2, 'src/export-summary.js': s2ExportSummary };

function createS2InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: S2_BASE, message: 'chore: 初始化订单导出', parents: [], tree: S2_T0, lane: 0, date: '2026-12-04 10:00' }),
    seedCommit({
      sha: S2_C1,
      message: 'feat: 新增导出任务队列',
      parents: [S2_BASE],
      tree: S2_T1,
      lane: 0,
      date: '2026-12-05 11:20',
    }),
    seedCommit({
      sha: S2_C2,
      message: 'fix: 修正汇总金额精度',
      parents: [S2_C1],
      tree: S2_T2,
      lane: 0,
      date: '2026-12-05 15:40',
    }),
    seedCommit({
      sha: S2_C3,
      message: 'feat: 导出订单汇总文案',
      parents: [S2_C2],
      tree: S2_T3,
      lane: 0,
      date: '2026-12-06 09:15',
    }),
  ];
  return buildScenarioState({
    caseId: 's2',
    commits,
    headBranch: 'main',
    branches: { main: S2_BASE },
    remote: { main: S2_BASE },
    origHead: S2_C3,
    reflog: [
      { sha: S2_BASE, message: 'reset: moving to HEAD~3' },
      { sha: S2_C3, message: 'commit: feat: 导出订单汇总文案' },
      { sha: S2_C2, message: 'commit: fix: 修正汇总金额精度' },
      { sha: S2_C1, message: 'commit: feat: 新增导出任务队列' },
      { sha: S2_BASE, message: 'commit (initial): chore: 初始化订单导出' },
    ],
  });
}

const s2: CaseDefinition = {
  id: 's2',
  module: 'reset',
  code: 'S2',
  index: '08',
  title: 'reset --hard 手滑多退了三步：三个本地提交靠 reflog 找回',
  hook: '被 reset 移走的提交还在对象库里；git reflog 记录着 HEAD 的每一次移动',
  summary:
    '本地 main 上一口气提交了三个还未推送的功能，本想只撤最后一个，结果手滑执行了 git reset --hard HEAD~3：分支、暂存区、工作区全都回到了 origin/main 的位置。三个提交从历史里「消失」了——但它们仍然躺在 reflog 里，等你把它们带回来。',
  constraints: ['origin/main 停在 4c7e1a9', '三个本地提交未推送', '恢复到 2d6a8f1', '工作区干净'],
  brief: [
    '你在本地 main 上连做了三个提交：a3f8d26「feat: 新增导出任务队列」、5b9c7e4「fix: 修正汇总金额精度」、2d6a8f1「feat: 导出订单汇总文案」，都还没有推送到 origin/main（远端仍停在 4c7e1a9）。',
    '本来只想撤掉最后一个提交，结果手滑敲了 git reset --hard HEAD~3。现在分支、暂存区、工作区全都回到了 4c7e1a9，三个提交看似蒸发。请把它们完整找回来，让 main 重新指向 2d6a8f1，工作区恢复干净。',
  ],
  rules: [
    'reset 只是移动分支指针，并不会立刻删除提交对象；被移走的提交仍然保存在本地对象库里，并由 reflog 指路。',
    '最终状态：main 指向 2d6a8f1，暂存区与工作区都与 2d6a8f1 的文件树一致；origin/main 保持 4c7e1a9。',
  ],
  tags: ['reset --hard', 'git reflog', 'ORIG_HEAD', '误删恢复'],
  duration: '约 7 分钟',
  difficulty: '进阶',
  accent: 'blue',
  workBranch: 'main',
  protectedBranches: ['main'],
  goals: [
    {
      id: 'head-restored',
      label: 'main 重新指向 2d6a8f1（三个本地提交都回到历史里）',
      check: (s) => branchHead(s, 'main') === S2_C3,
    },
    {
      id: 'worktree-restored',
      label: '暂存区与工作区都恢复到 2d6a8f1 的内容（src/export-summary.js 等文件回来）',
      check: (s) => sameTree(s.stage, S2_T3) && sameTree(s.working, S2_T3),
    },
    {
      id: 'on-main',
      label: 'HEAD 仍附着在 main 分支上（没有变成分离 HEAD）',
      check: (s) => currentBranch(s) === 'main',
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: 'git reset --hard HEAD~3 之后分支回到了 4c7e1a9，三个提交看似消失。第一步应该做什么？',
    options: [
      {
        id: 'reflog-recover',
        title: '用 reflog 找到 reset 前的 HEAD，再 reset 回去',
        code: 'git reflog\ngit reset --hard HEAD@{1}',
        correct: true,
        explain:
          '对。reflog 记下了 HEAD 的每一次移动：HEAD@{0} 是刚才的 reset，HEAD@{1} 就是 reset 前的 2d6a8f1。执行 git reset --hard HEAD@{1} 即可让 main、暂存区、工作区一起回到那一刻。',
      },
      {
        id: 'rewrite-by-hand',
        title: '照着记忆重新改一遍文件再提交',
        code: '（重新手写代码）git add -A && git commit -m "重新提交"',
        correct: false,
        explain:
          '既费力又会造出新的 SHA 和提交记录：三个原始提交、提交说明、时间线全都变了，同事若基于它们工作也会对不上。它们其实还在对象库里。',
      },
      {
        id: 'force-push',
        title: '用强推把远端也改成当前状态',
        code: 'git push --force origin main',
        correct: false,
        explain:
          '方向完全错了：本地此刻和远端都停在 4c7e1a9，强推毫无意义；main 还是受保护的共享分支，强推会被直接拒绝并记一次越界。',
      },
    ],
    successNote: '方向正确：先在 git reflog 里找到 reset 前的提交，再 reset --hard HEAD@{1}。终端已解锁。',
  },
  hints: {
    l1: 'reset 只是把分支指针往回拨，提交内容并没有被销毁。git reflog 记录着 HEAD 的每一步移动——找到「reset: moving to HEAD~3」之前的那一条，把它当作新的落点。',
    l2: [
      { text: '查看 HEAD 的移动记录，找出 reset 前的那条', command: 'git reflog' },
      { text: '把 main、暂存区、工作区一起恢复到 reset 前的位置', command: 'git reset --hard HEAD@{1}' },
      { text: '确认 main 顶端与工作区都恢复了', command: 'git status' },
    ],
    l3: [
      { text: '① git reflog 第一行是刚才的 reset，第二行 HEAD@{1} 指向 2d6a8f1 —— 那正是你丢失的位置。', command: 'git reflog' },
      { text: '② git reset --hard HEAD@{1}：把分支指针移回 2d6a8f1，同时让暂存区、工作区与它一致。也可以用 SHA：git reset --hard 2d6a8f1。', command: 'git reset --hard HEAD@{1}' },
      { text: '③ git status 应显示 On branch main、工作区干净；git log --oneline -n 4 能看到三个提交都回来了。', command: 'git status' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'git reflog 找位置，再 reset --hard 回去',
      summary: '在 reflog 中找到 reset: moving to HEAD~3 的上一条记录 HEAD@{1}，把分支与两区一起恢复。',
      steps: ['git reflog', 'git reset --hard HEAD@{1}', 'git status'],
      note: 'HEAD@{1} 是「上一次 HEAD 所在的位置」；它和提交 SHA 一样可以直接当作 reset 的目标。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: '用 ORIG_HEAD 或完整 SHA 作为落点',
      summary: 'reset 会把移动前的 HEAD 记入 ORIG_HEAD；本例 ORIG_HEAD 就是 2d6a8f1。',
      steps: ['git reset --hard ORIG_HEAD', 'git status'],
      note: 'ORIG_HEAD 会被下一次 reset / merge 覆盖；如果中间又执行过别的操作，还是用 reflog 或 SHA 更稳妥。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: '凭记忆重写代码，或用强推「解决」',
      summary: '重写会产出全新的提交历史，原始提交其实完好无损地留在对象库；强推对本地回退没有任何帮助，还会被保护分支拒绝。',
      steps: [
        '（重新手写三个提交）    ← 新 SHA、新时间线，原始提交白白浪费',
        'git push --force origin main    ← protected branch hook declined，且此刻本地与远端一致',
      ],
      note: '真正该担心的是从未提交过的工作区改动：那种内容 reflog 救不回来。已经 commit 的东西，基本都有后悔药。',
    },
  ],
  takeaway: 'reset 只是移动分支指针，提交对象仍留在本地；--hard 误操作后第一反应应是 git reflog，找到 reset 前的 HEAD@{1} 再 reset 回去。',
  reportTitle: '三个本地提交完好找回，main 回到 2d6a8f1。',
  reportNote: 'reflog 是你的时间机器：它记录了 HEAD 的每一次移动，包括 reset、merge、commit。只要提交过，就还有找回的机会。',
  initialState: createS2InitialState(),
};

/* ========================================================================== */
/* S3 · 本地误合了实验分支（尚未推送）：reset --hard ORIG_HEAD 干净撤回          */
/* ========================================================================== */

const S3_BASE = '8e2d5a1';
const S3_C1 = '4f7b9c3';
const S3_C2 = 'a6d3e82';
const S3_F1 = 'c9e1b74';
const S3_F2 = '3b8f6d0';
const S3_MERGE = 'f5a2c19';
const S3_EXPERIMENT = 'feat/experiment';

const s3Readme = lines('# 结账页', '', 'GitAtlas 演练仓库：优惠码输入与一键下单实验。');

const s3CouponBase = lines(
  'export function normalizeCode(code) {',
  '  return code.trim();',
  '}',
);

const s3CouponLower = lines(
  'export function normalizeCode(code) {',
  '  return code.trim().toUpperCase();',
  '}',
);

const s3OneClick = lines(
  'export function oneClickOrder(cart) {',
  '  return { cart, submitted: true };',
  '}',
);

const s3OneClickEvents = lines(
  'export function trackOneClick(payload) {',
  "  return { event: 'one_click_order', payload };",
  '}',
);

const S3_T0: FileMap = { 'README.md': s3Readme, 'src/coupon.js': s3CouponBase };
const S3_T1: FileMap = { ...S3_T0, 'src/coupon-input.js': lines('export function readCouponInput(value) {', '  return value;', '}') };
const S3_T2: FileMap = { ...S3_T1, 'src/coupon.js': s3CouponLower };
const S3_TF1: FileMap = { ...S3_T2, 'src/one-click.js': s3OneClick };
const S3_TF2: FileMap = { ...S3_TF1, 'src/one-click-events.js': s3OneClickEvents };
const S3_TMERGE: FileMap = { ...S3_TF2 };

function createS3InitialState() {
  const commits: Commit[] = [
    seedCommit({ sha: S3_BASE, message: 'chore: 初始化结账页', parents: [], tree: S3_T0, lane: 0, date: '2026-11-30 09:00' }),
    seedCommit({
      sha: S3_C1,
      message: 'feat: 新增优惠码输入框',
      parents: [S3_BASE],
      tree: S3_T1,
      lane: 0,
      date: '2026-12-01 10:30',
    }),
    seedCommit({
      sha: S3_C2,
      message: 'fix: 优惠码统一转大写',
      parents: [S3_C1],
      tree: S3_T2,
      lane: 0,
      date: '2026-12-02 14:05',
    }),
    seedCommit({
      sha: S3_F1,
      message: 'experiment: 结账页一键下单',
      parents: [S3_C2],
      tree: S3_TF1,
      lane: 1,
      date: '2026-12-03 11:20',
      tone: 'feature',
    }),
    seedCommit({
      sha: S3_F2,
      message: 'experiment: 一键下单埋点',
      parents: [S3_F1],
      tree: S3_TF2,
      lane: 1,
      date: '2026-12-03 15:50',
      tone: 'feature',
    }),
    seedCommit({
      sha: S3_MERGE,
      message: "Merge branch 'feat/experiment' into main",
      parents: [S3_C2, S3_F2],
      tree: S3_TMERGE,
      lane: 0,
      date: '2026-12-04 09:40',
      tone: 'merge',
    }),
  ];
  return buildScenarioState({
    caseId: 's3',
    commits,
    headBranch: 'main',
    branches: { main: S3_MERGE, [S3_EXPERIMENT]: S3_F2 },
    remote: { main: S3_C2 },
    origHead: S3_C2,
    reflog: [
      { sha: S3_MERGE, message: "merge feat/experiment: Merge made by the 'ort' strategy." },
      { sha: S3_C2, message: 'commit: fix: 优惠码统一转大写' },
      { sha: S3_C1, message: 'commit: feat: 新增优惠码输入框' },
      { sha: S3_BASE, message: 'commit (initial): chore: 初始化结账页' },
    ],
  });
}

const s3: CaseDefinition = {
  id: 's3',
  module: 'reset',
  code: 'S3',
  index: '09',
  title: '本地误合了实验分支（还没推送）：用 ORIG_HEAD 干净撤回',
  hook: 'merge 会把合并前的 HEAD 记进 ORIG_HEAD；未推送的本地合并可以直接 reset --hard 撤回',
  summary:
    '你在本地 main 上执行了 git merge feat/experiment，生成了合并提交 f5a2c19，还没推送就发现实验功能根本不能上线。origin/main 仍停在 a6d3e82，本地历史也还没人拉取——这次合并可以直接从历史里抹掉，不必留下回滚提交，但要选对 reset 的落点与模式。',
  constraints: ['合并尚未推送', '历史里不留合并提交', '不留回滚提交', '保留 feat/experiment 分支'],
  brief: [
    '你在本地 main 上刚完成 git merge feat/experiment：把实验分支里的 src/one-click.js 与 src/one-click-events.js 合了进来，生成合并提交 f5a2c19。此时 origin/main 仍停在 a6d3e82。',
    '联调前你确认「一键下单」的实验方案根本不能上线。既然合并还没推送、也没有别人拉取，最干净的做法是把它从本地历史里直接拿掉——既不留合并提交，也不追加回滚提交；同时 feat/experiment 分支保留下来，方便以后继续研究。',
  ],
  rules: [
    '合并还没有推送：直接改写本地 main 的历史即可，不需要 revert，也不需要碰远端。',
    '最终状态：main 回到合并前的 a6d3e82；暂存区、工作区都与 a6d3e82 一致；feat/experiment 仍指向 3b8f6d0；origin/main 保持 a6d3e82。',
  ],
  tags: ['reset --hard', 'ORIG_HEAD', '撤回本地合并'],
  duration: '约 7 分钟',
  difficulty: '进阶',
  accent: 'blue',
  workBranch: 'main',
  featureBranch: S3_EXPERIMENT,
  protectedBranches: ['main'],
  goals: [
    {
      id: 'merge-undone',
      label: '仍在 main 分支上，且 main 回到合并前的 a6d3e82（合并提交 f5a2c19 已不在历史中）',
      check: (s) => currentBranch(s) === 'main' && branchHead(s, 'main') === S3_C2,
    },
    {
      id: 'worktree-clean',
      label: '暂存区与工作区都回到 a6d3e82（实验分支的两个文件已不在工作区）',
      check: (s) => sameTree(s.stage, S3_T2) && sameTree(s.working, S3_T2),
    },
    {
      id: 'experiment-kept',
      label: 'feat/experiment 分支仍保留在 3b8f6d0，没有被顺手删除',
      check: (s) => branchHead(s, S3_EXPERIMENT) === S3_F2,
    },
  ],
  decision: {
    eyebrow: '现场判断 · 先想清楚再动手',
    question: '本地 main 上刚生成了**尚未推送**的合并提交 f5a2c19，现在要把它从历史里彻底撤回（不留合并、也不留回滚提交）。应该用哪条命令？',
    options: [
      {
        id: 'revert-merge',
        title: '用 -m 1 回滚这次合并，追加一个回滚提交',
        code: 'git revert -m 1 f5a2c19',
        correct: false,
        explain:
          '这是「合并已经推送」时的做法。这里合并还没出本地，revert 会把合并提交和回滚提交都留在历史里，平白多出两条记录。',
      },
      {
        id: 'reset-orig',
        title: 'reset --hard 到 ORIG_HEAD，三个区一起回到合并前',
        code: 'git reset --hard ORIG_HEAD',
        correct: true,
        explain:
          '对。merge 在动手前会把当时的 HEAD（a6d3e82）记进 ORIG_HEAD。reset --hard ORIG_HEAD 让 main、暂存区、工作区一起回到合并前，本地历史干净如初；因为合并还没推送，之后正常 push 也不会有任何变化。',
      },
      {
        id: 'reset-soft-orig',
        title: 'reset --soft 到 ORIG_HEAD，保留合并结果',
        code: 'git reset --soft ORIG_HEAD',
        correct: false,
        explain:
          '分支指针回到了 a6d3e82，但暂存区与工作区原样不动：实验分支的两个文件仍留在工作区，甚至已经躺在暂存区变成待提交改动，相当于换了个方式把实验代码留着。',
      },
      {
        id: 'merge-abort',
        title: 'git merge --abort 中止合并',
        code: 'git merge --abort',
        correct: false,
        explain:
          '--abort 只针对「还在进行中、尚未提交」的合并。这次合并早已提交成 f5a2c19，不存在 MERGE_HEAD，会直接报 There is no merge to abort。',
      },
    ],
    successNote: '方向正确：未推送的本地合并用 reset --hard ORIG_HEAD 直接撤回。终端已解锁。',
  },
  hints: {
    l1: '先确认这次合并到底推没推：git status 会告诉你 main 领先 origin/main 多少。合并还没离开本地，就不必用 revert 留痕；merge 之前 HEAD 的位置被保存在 ORIG_HEAD 里，这是现成的落点。',
    l2: [
      { text: '看清当前 main 领先远端什么、顶端是什么提交', command: 'git status' },
      { text: '把 main、暂存区、工作区一起退回合并前（ORIG_HEAD）', command: 'git reset --hard ORIG_HEAD' },
      { text: '复查：main 回到 a6d3e82，工作区干净，feature 分支仍在', command: 'git status' },
    ],
    l3: [
      { text: '① git log --oneline -n 3 会看到顶端合并提交 f5a2c19，它的第一父提交就是合并前的 a6d3e82。', command: 'git log --oneline -n 3' },
      { text: '② ORIG_HEAD 由 merge 自动记录，指向合并前的 a6d3e82；reset --hard 会把分支与暂存区、工作区一起带回那一刻。', command: 'git reset --hard ORIG_HEAD' },
      { text: '③ 复查：On branch main 且 working tree clean；git branch 里 feat/experiment 仍指向 3b8f6d0；origin/main 没有动。', command: 'git status' },
    ],
  },
  plans: [
    {
      kind: 'recommended',
      badge: '推荐',
      title: 'reset --hard ORIG_HEAD：用合并前的位置一键回车',
      summary: 'ORIG_HEAD 记着 merge 之前的 HEAD（a6d3e82），--hard 让分支与两区一起回到合并前。',
      steps: ['git status', 'git reset --hard ORIG_HEAD', 'git status'],
      note: '未推送的本地合并：reset --hard ORIG_HEAD 比「revert 回滚」干净——历史里不会留下合并与回滚两条记录。',
    },
    {
      kind: 'alternative',
      badge: '备选',
      title: 'reset --hard HEAD~1 或直接写 a6d3e82',
      summary: '合并提交的第一父提交就是合并前的 main，所以 HEAD~1 与 a6d3e82 等价。',
      steps: ['git reset --hard HEAD~1', 'git status'],
      note: 'HEAD~1 只沿着第一父提交走；对合并提交而言，HEAD~1 回到 main 合并前的位置，而不是实验分支。',
    },
    {
      kind: 'forbidden',
      badge: '禁区',
      title: 'revert -m 1 留痕、reset --soft 留文件、merge --abort 空操作',
      summary: '合并尚未推送时这三招都不对：revert 多此一举，--soft 把实验文件留在暂存区，--abort 根本没有进行中的合并可中止。',
      steps: [
        'git revert -m 1 f5a2c19    ← 历史里多出合并 + 回滚两条提交，适合已推送场景',
        'git reset --soft ORIG_HEAD ← HEAD 回去了，但实验文件仍在暂存区/工作区',
        'git merge --abort          ← fatal: There is no merge to abort (MERGE_HEAD missing)',
      ],
      note: '如果这次合并已经推到远端、被别人拉取，那就只能 revert -m 1 —— 判断标准永远是「推没推」。',
    },
  ],
  takeaway: '未推送的本地合并可以直接撤回：reset --hard ORIG_HEAD（或 HEAD~1）让分支、暂存区、工作区一起回到合并前；已推送的合并才需要 revert -m 1。',
  reportTitle: '实验合并干干净净撤回，历史与合并前一模一样。',
  reportNote: 'ORIG_HEAD 是 merge / reset 留下的「前一步」坐标；判断用 reset 还是 revert，关键只看这次历史有没有离开本地。',
  initialState: createS3InitialState(),
};

export const RESET_CASES: CaseDefinition[] = [s1, s2, s3];

/** 仅用于在类型层面确认 CaseId 与定义一致 */
export type ResetCaseId = Extract<CaseId, 's1' | 's2' | 's3'>;
