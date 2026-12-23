import type { CommandId } from './commands';

/** 学习站点的一站：首页学习路线的核心数据 */
export interface LearningStage {
  id: string;
  /** 站点编号，如 STAGE 01 */
  code: string;
  title: string;
  /** 一句话说明这一站要解决什么 */
  tagline: string;
  duration: string;
  accent: 'teal' | 'blue' | 'indigo' | 'amber' | 'coral' | 'ink';
  /** 学完这一站能做到什么 */
  goal: string;
  /** 必须掌握的知识点（3–4 条） */
  concepts: string[];
  /** 本站涉及的命令（链接到参数脑图） */
  commands: CommandId[];
  /** 在知识图谱中默认聚焦的命令 */
  graphFocus: CommandId;
  /** 参数脑图默认打开的命令 */
  mindmap: CommandId;
  /** 对应的场景任务（可选） */
  task?: { to: string; label: string; note: string };
  /** 学完后的自测问题 */
  selfCheck: string;
}

export const LEARNING_STAGES: LearningStage[] = [
  {
    id: 'model',
    code: 'STAGE 01',
    title: '先建立心智模型：四个区域与三种对象',
    tagline: '不背命令，先知道一次改动在 Git 里是怎么流动的。',
    duration: '8 分钟',
    accent: 'teal',
    goal: '能用自己的话说清工作区、暂存区、本地仓库、远程仓库的关系，以及 HEAD 与分支指针到底指向什么。',
    concepts: [
      '四个区域：工作区（正在改的文件）→ 暂存区（下一次提交的候选）→ 本地仓库（提交历史）→ 远程仓库（origin）',
      '三种对象：提交是不可变快照（带 SHA 与父提交）；分支只是指向某个提交的可移动指针；HEAD 指向当前所在的分支或提交',
      '一句话主线：add 把改动放进暂存区，commit 存成快照，push 发布到远端；其余命令都在观察、分叉或撤销这条线',
    ],
    commands: ['status', 'add', 'commit', 'push'],
    graphFocus: 'commit',
    mindmap: 'status',
    selfCheck: '打开知识图谱，沿着 add → commit → push 走一遍，能说出每条箭头在哪些区域之间搬运内容。',
  },
  {
    id: 'first-commit',
    code: 'STAGE 02',
    title: '第一次提交：init → status → add → commit → log',
    tagline: '把改动送进仓库的最小闭环，先把节奏练成肌肉记忆。',
    duration: '12 分钟',
    accent: 'blue',
    goal: '独立完成一次干净提交，并能用 status / diff / log 解释每一步发生了什么。',
    concepts: [
      'init 只搭仓库骨架；真正被 commit 的是暂存区里的内容，而不是工作区此刻的样子',
      'add 的范围：<文件>、.、-A、-u 的区别，以及 -p 按代码块暂存',
      'commit -m / -am / --amend 的边界：-am 不会包含未跟踪的新文件，已推送的提交不要 amend',
      '提交前自检：git status 看清清单，git diff --staged 核对将要提交的每一行',
    ],
    commands: ['init', 'status', 'add', 'commit', 'log', 'diff'],
    graphFocus: 'add',
    mindmap: 'commit',
    selfCheck: '不看笔记回答：改了已有文件但忘记 add，直接 git commit 会发生什么？',
  },
  {
    id: 'branch',
    code: 'STAGE 03',
    title: '分支与合并：branch / switch / merge 的四种写法',
    tagline: '并行开发的核心不是命令，而是「当前 HEAD 在哪条分支上」。',
    duration: '15 分钟',
    accent: 'indigo',
    goal: '能创建并切换分支，区分快进合并与三方合并，说清 --no-ff / --ff-only / --squash 各自换来什么。',
    concepts: [
      'branch 只创建不切换；switch -c 创建并切换；switch - 切回上一个分支',
      'merge 默认能快进就快进；--no-ff 强制留下合并提交；--ff-only 拒绝分叉；--squash 把对方压成一个待提交变更',
      '冲突处理：改文件 → git add 标记已解决 → git commit 或 merge --continue；想放弃用 merge --abort',
      '合并提交有多个父提交，之后整体回滚要写 revert -m 1 <合并提交>',
    ],
    commands: ['branch', 'switch', 'merge', 'log'],
    graphFocus: 'merge',
    mindmap: 'merge',
    task: { to: '/cases/m1', label: '去 M1：重做一次坏合并', note: '场景任务 · 事故现场 / 合并篇' },
    selfCheck: '能说出 --no-ff 与默认合并的区别，以及什么情况下 merge 会进入冲突状态。',
  },
  {
    id: 'undo',
    code: 'STAGE 04',
    title: '撤销与找回：reset 三档、revert 与 reflog',
    tagline: '先分清「改写历史」还是「追加历史」，再决定是否动手。',
    duration: '18 分钟',
    accent: 'amber',
    goal: '按「是否已推送」选对 reset / revert，并知道 reflog 能救回什么、救不回什么。',
    concepts: [
      'reset --soft / --mixed / --hard 的差别：改动最后落在暂存区、工作区，还是被直接丢弃',
      '已推送的提交用 revert：新增反向提交，不改写共享历史；回滚合并提交必须加 -m 1 指定主线父提交',
      '一次回滚多个提交：git revert --no-commit A B C，再统一 commit，历史更干净',
      'reflog 是本地安全网：能找到被 reset 或删除分支移走的提交号，但找不到从未提交的内容',
    ],
    commands: ['reset', 'revert', 'reflog'],
    graphFocus: 'reset',
    mindmap: 'reset',
    task: { to: '/cases/s1', label: '去 S1：用 --soft 撤回 WIP 提交', note: '场景任务 · 事故现场 / 重置篇' },
    selfCheck: '回答：reset --hard 丢掉的未提交改动，还能用 reflog 找回来吗？为什么？',
  },
  {
    id: 'remote',
    code: 'STAGE 05',
    title: '远程协作：remote / fetch / push 与强推边界',
    tagline: '推送被拒绝多半不是网络问题，而是历史走向不一致。',
    duration: '12 分钟',
    accent: 'ink',
    goal: '理解 origin/* 与本地分支的区别，会用 fetch 先看后合，能说清 --force-with-lease 与 --force 的差别。',
    concepts: [
      'remote 是地址簿；origin 只是默认远端名，不是 Git 的关键字',
      'fetch 只更新 origin/* 引用，不改工作区；pull ≈ fetch + merge，冲突会立刻落到工作区',
      'push 只在快进时被接受；被拒绝时先 fetch，再 merge 或 revert 整合，然后普通 push',
      '共享分支禁止强推；个人分支确实要改写历史时用 --force-with-lease，而不是 --force',
    ],
    commands: ['remote', 'fetch', 'push'],
    graphFocus: 'push',
    mindmap: 'push',
    task: { to: '/cases/f1', label: '去 F1：用 --force-with-lease 重推个人分支', note: '场景任务 · 事故现场 / 强制推送篇' },
    selfCheck: '同事先推了新提交，你的 push 被拒绝，下一步应该敲什么？为什么不加 --force？',
  },
  {
    id: 'cases',
    code: 'STAGE 06',
    title: '场景任务：把命令放进真实事故里',
    tagline: '知识图谱告诉你关系，参数脑图告诉你怎么选，事故现场检验你能不能做对。',
    duration: '30–60 分钟',
    accent: 'coral',
    goal: '在合并、回滚、重置、强制推送四个篇章的 12 起事故里综合运用 merge / reset / revert / push，并做出「是否已推送、是否共享」的现场判断。',
    concepts: [
      '合并篇 M1–M3：坏合并未推送、误合已推送、快进发布要整体撤回',
      '回滚篇 R1–R3：revert -m 1 撤回合并、revert 撤销回滚、夹心多提交回滚',
      '重置篇 S1–S3：--soft / --mixed / --hard 三档、reflog 找回误删、ORIG_HEAD 撤回本地合并',
      '强制推送篇 F1–F3：--force-with-lease 重推个人分支、stale info 拦下覆盖、reflog + lease 恢复误强推',
    ],
    commands: ['merge', 'reset', 'revert', 'push'],
    graphFocus: 'reset',
    mindmap: 'revert',
    task: { to: '/tasks', label: '查看全部 12 起场景任务', note: '场景任务 · 事故现场 / 四个篇章' },
    selfCheck: '12 起事故都能独立判断并达成目标、且没有触发任何越界操作，就说明这些命令已经真正用起来了。',
  },
];

/** 按 stage id 取站点 */
export function getStage(id: string | null | undefined): LearningStage | undefined {
  if (!id) return undefined;
  return LEARNING_STAGES.find((stage) => stage.id === id);
}

