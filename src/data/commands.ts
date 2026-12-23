/**
 * GitAtlas 命令知识数据：知识图谱节点 / 关系边 + 每个命令的参数脑图。
 * 这里维护的是「学习内容」，与模拟器（src/sim）相互独立；
 * 所有命令都能在模拟器里执行（见 SUPPORTED_COMMANDS），保证学到即练到。
 */

/** 命令分类：用于图谱、脑图列表与学习路线中的配色与分组 */
export type CommandGroupId = 'basics' | 'inspect' | 'branch' | 'undo' | 'remote';

export interface CommandGroup {
  id: CommandGroupId;
  label: string;
  short: string;
  hint: string;
  accent: 'teal' | 'blue' | 'indigo' | 'amber' | 'ink';
}

export const COMMAND_GROUPS: CommandGroup[] = [
  { id: 'basics', label: '起步与提交', short: '起步', hint: '把改动放进仓库的最小闭环', accent: 'teal' },
  { id: 'inspect', label: '观察与诊断', short: '观察', hint: '动手之前先看清仓库状态', accent: 'blue' },
  { id: 'branch', label: '分支与合并', short: '分支', hint: '并行开发、切换与整合', accent: 'indigo' },
  { id: 'undo', label: '撤销与找回', short: '撤销', hint: '改错了怎么退、怎么救', accent: 'amber' },
  { id: 'remote', label: '远程协作', short: '远程', hint: '与 origin 之间的上传和下载', accent: 'ink' },
];

export const COMMAND_IDS = [
  'init',
  'status',
  'add',
  'commit',
  'diff',
  'log',
  'branch',
  'switch',
  'merge',
  'reset',
  'revert',
  'reflog',
  'remote',
  'fetch',
  'push',
] as const;

export type CommandId = (typeof COMMAND_IDS)[number];

/** 参数节点的语气：普通 / 推荐 / 谨慎 / 危险 */
export type ParamTone = 'normal' | 'safe' | 'warn' | 'danger';

/** 脑图第三层：一个具体参数（叶子） */
export interface ParamLeaf {
  id: string;
  /** 参数写法，如 --soft 或 HEAD~1 */
  syntax: string;
  /** 一句话标题：这个参数到底做了什么 */
  title: string;
  /** 与同组其它参数的关键区别 */
  distinction: string;
  /** 什么场景下用它 */
  scenario: string;
  /** 示例命令（可选） */
  example?: string;
  /** 风险提示 / 注意事项（可选） */
  caution?: string;
  tone?: ParamTone;
}

/** 脑图第二层：一组参数（按维度聚合） */
export interface ParamGroup {
  id: string;
  label: string;
  hint: string;
  leaves: ParamLeaf[];
}

export interface CommandDoc {
  id: CommandId;
  /** 展示名，如 git reset */
  name: string;
  group: CommandGroupId;
  /** 一句话定位，出现在图谱详情与脑图根节点 */
  tagline: string;
  /** 两三句话说明命令的作用与边界 */
  summary: string;
  /** 主要作用的区域，如「本地仓库 → 历史」 */
  zone: string;
  /** 参数脑图 */
  params: ParamGroup[];
  /** 最容易踩的一个坑 */
  pitfall: string;
  /** 关联的事故现场案例（四个篇章共 12 案，id 见 data/types.ts） */
  cases?: string[];
}

/* -------------------------------------------------------------------------- */
/* 15 个核心命令                                                               */
/* -------------------------------------------------------------------------- */

export const COMMANDS: Record<CommandId, CommandDoc> = {
  init: {
    id: 'init',
    name: 'git init',
    group: 'basics',
    tagline: '把一个普通目录变成 Git 仓库',
    summary:
      '在当前目录下创建隐藏的 .git 目录，从此这个目录里的文件变更都可以被跟踪。它只搭好仓库骨架，不会自动提交任何文件。',
    zone: '工作区 → 仓库起点',
    params: [
      {
        id: 'init-form',
        label: '仓库形态',
        hint: '要不要工作区，决定了这个仓库拿来做什么',
        leaves: [
          {
            id: 'init-here',
            syntax: 'git init',
            title: '在当前目录初始化',
            distinction: '保留目录里已有的文件，只新增 .git；不会自动 add / commit。',
            scenario: '把已经写了一部分的本地项目纳入版本管理。',
            example: 'git init',
          },
          {
            id: 'init-dir',
            syntax: 'git init <目录>',
            title: '先建目录再初始化',
            distinction: 'Git 会替你新建这个目录，并在其中初始化仓库。',
            scenario: '从一个全新的空项目开始时。',
            example: 'git init checkout-service',
          },
          {
            id: 'init-bare',
            syntax: 'git init --bare',
            title: '裸仓库：没有工作区',
            distinction: '没有可编辑的文件，也没有暂存区，只保存提交数据，专门充当远端。',
            scenario: '自建一个 Git 服务端仓库，例如放到内网服务器上。',
            example: 'git init --bare /srv/git/checkout.git',
            caution: '裸仓库里不能直接写代码或提交，日常开发不要用它。',
            tone: 'warn',
          },
        ],
      },
      {
        id: 'init-branch',
        label: '初始分支名',
        hint: '第一次提交会落在哪条分支上',
        leaves: [
          {
            id: 'init-b-main',
            syntax: 'git init -b main',
            title: '直接指定初始分支为 main',
            distinction: '省去初始化后再 git branch -m 改名这一步；旧版本 Git 需用配置 init.defaultBranch。',
            scenario: '新项目要与远端 main 分支保持一致时。',
            example: 'git init -b main',
          },
          {
            id: 'init-b-master',
            syntax: 'git init -b trunk',
            title: '自定义任意分支名',
            distinction: '分支名本身没有魔法，只是引用名；团队约定叫什么就设什么。',
            scenario: '团队主干分支命名不是 main / master 时。',
            example: 'git init -b trunk',
          },
        ],
      },
    ],
    pitfall: 'git init 不会自动提交，也不会自动关联远端；初始化后仍要 add、commit，再 remote add + push。',
  },

  status: {
    id: 'status',
    name: 'git status',
    group: 'inspect',
    tagline: '先看状态，再敲命令',
    summary:
      '告诉你当前在哪个分支、暂存区里有什么、工作区里有哪些未暂存或未跟踪的文件，以及本地相对远端领先 / 落后几个提交。',
    zone: '工作区 · 暂存区 · 当前分支',
    params: [
      {
        id: 'status-detail',
        label: '输出详细度',
        hint: '从给人看的完整版，到给脚本用的精简版',
        leaves: [
          {
            id: 'status-full',
            syntax: 'git status',
            title: '完整输出',
            distinction: '分块列出已暂存、未暂存、未跟踪文件，并给出下一步提示命令。',
            scenario: '提交前确认「到底会提交哪些东西」。',
            example: 'git status',
          },
          {
            id: 'status-short',
            syntax: 'git status -s',
            title: '精简两列输出（--short）',
            distinction: '第一列是暂存区状态，第二列是工作区状态；?? 表示未跟踪，A 新增、M 修改、D 删除。',
            scenario: '文件很多时快速扫一眼改动清单。',
            example: 'git status -s',
          },
          {
            id: 'status-branch',
            syntax: 'git status -sb',
            title: '精简版 + 分支与领先落后',
            distinction: '在第一行附带 ## main...origin/main [ahead 1]，一眼看出本地与远端差几个提交。',
            scenario: '推送前确认本地领先 / 落后情况。',
            example: 'git status -sb',
          },
          {
            id: 'status-ignored',
            syntax: 'git status --ignored',
            title: '把被忽略的文件也列出来',
            distinction: '默认不显示 .gitignore 忽略掉的文件，加 --ignored 才展示，用于排查「为什么这个文件没被跟踪」。',
            scenario: '怀疑 .gitignore 写错、误忽略了需要的文件时。',
            example: 'git status --ignored',
          },
        ],
      },
      {
        id: 'status-script',
        label: '脚本与细节',
        hint: '给脚本解析，或看清未跟踪目录里的每个文件',
        leaves: [
          {
            id: 'status-porcelain',
            syntax: 'git status --porcelain',
            title: '机器可读的稳定输出',
            distinction: '与 -s 类似，但格式被固定为稳定接口，不受颜色、配置与 Git 版本影响，专门给脚本和 CI 解析。',
            scenario: '在脚本里判断工作区是否干净，或列出改动文件路径。',
            example: 'git status --porcelain',
          },
          {
            id: 'status-uall',
            syntax: 'git status -uall',
            title: '展开未跟踪目录里的每个文件',
            distinction: '默认只显示未跟踪的目录名（如 ?? src/new/）；-uall 会把目录里的文件逐个列出来。',
            scenario: '想确认一个新目录里到底有哪些文件会被提交时。',
            example: 'git status -uall',
          },
        ],
      },
    ],
    pitfall: 'status 只读、不改任何东西；但它显示的是本地视角，远端有新提交时必须先 fetch 才会更新领先 / 落后数字。',
  },

  add: {
    id: 'add',
    name: 'git add',
    group: 'basics',
    tagline: '把改动放进暂存区，准备下一次提交',
    summary:
      '把工作区里的新增、修改或删除登记到暂存区（index）。提交时写入历史的是暂存区的内容，而不是工作区此刻的样子。',
    zone: '工作区 → 暂存区',
    params: [
      {
        id: 'add-scope',
        label: '暂存范围',
        hint: '到底把哪些改动放进去',
        leaves: [
          {
            id: 'add-file',
            syntax: 'git add <路径>',
            title: '暂存指定文件或目录',
            distinction: '只动你点名的路径；最可控，适合提交前逐个确认。',
            scenario: '只希望把某几个文件放进这次提交时。',
            example: 'git add src/checkout.js',
          },
          {
            id: 'add-dot',
            syntax: 'git add .',
            title: '暂存当前目录下的所有改动',
            distinction: '包含新增、修改、删除，但范围限于当前目录及其子目录，不涉及仓库其它位置。',
            scenario: '在仓库根目录、准备把本轮改动整体提交时。',
            example: 'git add .',
            caution: '先 git status 看一眼，别把 .env、构建产物一起带进去。',
            tone: 'warn',
          },
          {
            id: 'add-all',
            syntax: 'git add -A',
            title: '暂存整个仓库的所有改动',
            distinction: '无论当前在哪个子目录，都覆盖全仓库的新增、修改与删除（等价于 --all）。',
            scenario: '在子目录里操作，但想一次暂存整个仓库的改动时。',
            example: 'git add -A',
          },
          {
            id: 'add-update',
            syntax: 'git add -u',
            title: '只暂存已跟踪文件的修改与删除',
            distinction: '不会把任何未跟踪的新文件加进来，比 -A 更保守。',
            scenario: '只提交对已有文件的修补，不想误带新文件时。',
            example: 'git add -u',
          },
          {
            id: 'add-patch',
            syntax: 'git add -p',
            title: '按代码块交互式选择',
            distinction: '把改动拆成若干 hunk 逐块询问 y/n，可以让一个文件的不同改动进入不同提交。',
            scenario: '一个文件里混了两件事，想让提交历史更干净时。',
            example: 'git add -p src/checkout.js',
          },
        ],
      },
      {
        id: 'add-conflict',
        label: '冲突与特殊用法',
        hint: 'add 不只用来暂存普通改动',
        leaves: [
          {
            id: 'add-resolve',
            syntax: 'git add <冲突文件>',
            title: '标记冲突已解决',
            distinction: '把冲突文件手工改好后 add，相当于告诉 Git「这块我处理完了」；全部标记后 merge 提交才能收尾。',
            scenario: '解决合并 / 回滚冲突之后。',
            example: 'git add src/checkout.js',
            caution: '只 add 不检查冲突标记，会把 <<<<<<< 这类标记一起提交进历史。',
            tone: 'warn',
          },
          {
            id: 'add-intent',
            syntax: 'git add -N <文件>',
            title: '只登记文件名，不暂存内容',
            distinction: '（--intent-to-add）让新文件出现在 diff 里但不暂存内容，之后仍可用 git add -p 分块暂存。',
            scenario: '想把新文件按块拆分提交时。',
            example: 'git add -N src/new-file.js',
          },
        ],
      },
    ],
    pitfall: 'git commit -am 只能跳过已跟踪文件的 add；新建的未跟踪文件必须先 git add，否则不会进入提交。',
  },

  commit: {
    id: 'commit',
    name: 'git commit',
    group: 'basics',
    tagline: '把暂存区拍成一张不可变的快照',
    summary:
      '用暂存区里的内容生成一个新的提交对象（快照），记录父提交、作者、时间和提交说明，并移动当前分支指针。没有暂存的改动不会被提交。',
    zone: '暂存区 → 本地仓库',
    params: [
      {
        id: 'commit-msg',
        label: '提交内容与说明',
        hint: '最常用的三种提交姿势',
        leaves: [
          {
            id: 'commit-m',
            syntax: 'git commit -m "说明"',
            title: '带说明直接提交',
            distinction: '提交暂存区里已经 add 好的内容；-m 可以写多次，第一行是标题。',
            scenario: '绝大多数日常提交。',
            example: 'git commit -m "fix: 修复优惠券与礼品卡叠加计算"',
          },
          {
            id: 'commit-am',
            syntax: 'git commit -am "说明"',
            title: '跳过 add，直接提交已跟踪文件的修改',
            distinction: '等价于对已跟踪文件先 git add -u 再 commit；不会包含未跟踪的新文件。',
            scenario: '只改了已有文件、懒得单独 add 时。',
            example: 'git commit -am "chore: 调整退款文案"',
            caution: '新文件不在 -a 的范围内，别以为 -am 会把所有改动都提交。',
            tone: 'warn',
          },
          {
            id: 'commit-plain',
            syntax: 'git commit',
            title: '打开编辑器写完整说明',
            distinction: '适合需要写标题 + 正文 + 关联 issue 的提交，能写多行说明。',
            scenario: '改动较大、需要解释背景与影响时。',
            example: 'git commit',
          },
          {
            id: 'commit-amend',
            syntax: 'git commit --amend',
            title: '改写最近一次提交',
            distinction: '用当前暂存区替换上一次提交的内容，或只修改它的说明；提交号会变。',
            scenario: '刚提交完就发现漏了文件或写错说明，且还没推送时。',
            example: 'git commit --amend -m "更准确的说明"',
            caution: '已经推送到共享分支的提交不要 amend，否则需要强推并改写别人的历史。',
            tone: 'danger',
          },
        ],
      },
      {
        id: 'commit-special',
        label: '特殊情况',
        hint: '合并提交与空提交',
        leaves: [
          {
            id: 'commit-merge',
            syntax: 'git commit（合并冲突解决后）',
            title: '收尾一次合并 / 回滚',
            distinction: '合并或 revert 产生冲突时，解决并 git add 后再执行，才会生成合并提交或完成回滚。',
            scenario: '冲突全部标记为已解决之后。',
            example: 'git commit',
          },
          {
            id: 'commit-empty',
            syntax: 'git commit --allow-empty -m "说明"',
            title: '允许空提交',
            distinction: '不改任何文件也生成提交，用来触发 CI 或标记某个节点。',
            scenario: '需要一条空提交驱动流水线或打点发布时。',
            example: 'git commit --allow-empty -m "ci: 重新触发构建"',
          },
          {
            id: 'commit-allow-empty-msg',
            syntax: 'git commit -m ""',
            title: '空说明会被拒绝',
            distinction: 'Git 默认不允许空提交说明；确实需要空说明（不推荐）要加 --allow-empty-message。',
            scenario: '脚本自动化中偶尔遇到，平时应写清楚说明。',
            example: 'git commit --allow-empty-message -m ""',
            caution: '空说明会让 log 与排障变得困难，不要为了省事跳过说明。',
            tone: 'warn',
          },
        ],
      },
    ],
    pitfall: '提交内容来自暂存区而不是工作区：改完文件忘记 git add，再 commit 只会提交旧内容。',
    cases: ['m1', 'm2', 'r1', 'f1'],
  },

  diff: {
    id: 'diff',
    name: 'git diff',
    group: 'inspect',
    tagline: '在提交前看清「差异到底是什么」',
    summary:
      '默认比较工作区与暂存区；加上 --staged 比较暂存区与最新提交；也可以直接比较任意两个提交或分支。做代码审查和提交前自检的必备命令。',
    zone: '工作区 ↔ 暂存区 ↔ 提交',
    params: [
      {
        id: 'diff-target',
        label: '比较哪两边',
        hint: '最常混的三个对象',
        leaves: [
          {
            id: 'diff-work',
            syntax: 'git diff',
            title: '工作区 vs 暂存区',
            distinction: '只显示「还没 add」的改动；已经 add 进去的内容不会出现在这里。',
            scenario: '准备 add 之前，检查当前修改了哪些行。',
            example: 'git diff',
          },
          {
            id: 'diff-staged',
            syntax: 'git diff --staged',
            title: '暂存区 vs 最近一次提交',
            distinction: '（--cached 等价）只看「已经 add、即将被 commit」的改动。',
            scenario: 'commit 之前最后核对一次将要提交的内容。',
            example: 'git diff --staged',
          },
          {
            id: 'diff-head',
            syntax: 'git diff HEAD',
            title: '工作区 + 暂存区 vs 最近一次提交',
            distinction: '不管你 add 没 add，把所有相对上次提交的改动一次性看全。',
            scenario: '想看这一轮总共改了什么、不想区分是否已暂存时。',
            example: 'git diff HEAD',
          },
          {
            id: 'diff-commits',
            syntax: 'git diff <提交A> <提交B>',
            title: '任意两个提交 / 分支之间比较',
            distinction: '看 B 相对 A 改了什么；也可以写 main..feature 或 main...feature 看分叉后的差异。',
            scenario: '评审分支改动、对比两次发布之间到底变了什么。',
            example: 'git diff main..feature/gift-card',
          },
        ],
      },
      {
        id: 'diff-output',
        label: '只看摘要',
        hint: '文件很多时先看统计',
        leaves: [
          {
            id: 'diff-stat',
            syntax: 'git diff --stat',
            title: '只显示改动统计',
            distinction: '列出每个文件增删了多少行，不展开具体 diff 内容。',
            scenario: '快速浏览改动范围。',
            example: 'git diff --staged --stat',
          },
          {
            id: 'diff-name-only',
            syntax: 'git diff --name-only',
            title: '只列文件名',
            distinction: '最精简，只回答「哪些文件被改了」。',
            scenario: '写脚本处理改动文件，或快速点名文件。',
            example: 'git diff HEAD --name-only',
          },
          {
            id: 'diff-path',
            syntax: 'git diff -- <路径>',
            title: '限定只比较某个文件或目录',
            distinction: '双横线后面是路径，避免 Git 把路径误当成提交或分支名。',
            scenario: '大仓库里只想看某个模块的改动。',
            example: 'git diff HEAD -- src/checkout.js',
          },
        ],
      },
    ],
    pitfall: '只看 git diff 会漏掉已暂存的改动；提交前请用 git diff --staged 再核对一遍。',
  },

  log: {
    id: 'log',
    name: 'git log',
    group: 'inspect',
    tagline: '读懂提交历史与分支拓扑',
    summary:
      '从当前 HEAD 往回展示提交历史。配合 --oneline、--graph、--all 可以看清分叉与合并；配合路径或范围可以定位某次改动。',
    zone: '本地仓库 · 历史',
    params: [
      {
        id: 'log-style',
        label: '展示样式',
        hint: '从流水账到拓扑图',
        leaves: [
          {
            id: 'log-oneline',
            syntax: 'git log --oneline',
            title: '一行一个提交',
            distinction: '只显示短提交号与标题，最适合快速浏览。',
            scenario: '想快速知道最近提交了什么。',
            example: 'git log --oneline',
          },
          {
            id: 'log-graph',
            syntax: 'git log --oneline --graph --all',
            title: '带拓扑的提交图',
            distinction: '--graph 画出分叉与合并；--all 包含所有分支与远端引用，不只是当前分支。',
            scenario: '排查分支关系、确认某个提交有没有被合并进来。',
            example: 'git log --oneline --graph --all',
          },
          {
            id: 'log-patch',
            syntax: 'git log -p',
            title: '附带每次提交的完整补丁',
            distinction: '信息量最大，逐提交展示具体增删行。',
            scenario: '想弄清楚某段代码是哪次提交改的。',
            example: 'git log -p -2',
          },
          {
            id: 'log-stat',
            syntax: 'git log --stat',
            title: '附带改动文件统计',
            distinction: '比 -p 轻，只看每次提交动了哪些文件、增删多少行。',
            scenario: '回顾一批提交的大致影响范围。',
            example: 'git log --stat -5',
          },
        ],
      },
      {
        id: 'log-filter',
        label: '筛选与范围',
        hint: '历史很长时如何只看关心的部分',
        leaves: [
          {
            id: 'log-n',
            syntax: 'git log -n <数量>',
            title: '只看最近几条',
            distinction: '可简写为 -5；配合 --oneline 最常见。',
            scenario: '只想看最近几次改动时。',
            example: 'git log --oneline -5',
          },
          {
            id: 'log-first-parent',
            syntax: 'git log --first-parent',
            title: '只沿第一父提交走主线',
            distinction: '合并提交会跳到主线那一侧，忽略被合并分支内部的提交，主线更清爽。',
            scenario: '总结发布主线、查看合并节点时。',
            example: 'git log --first-parent --oneline',
          },
          {
            id: 'log-range',
            syntax: 'git log main..feature',
            title: '只看某个分支独有的提交',
            distinction: '两点范围表示「在 feature 里、但不在 main 里」的提交；反过来 feature..main 则相反。',
            scenario: '确认分支上到底多了哪些提交。',
            example: 'git log --oneline main..feature/gift-card',
          },
          {
            id: 'log-grep',
            syntax: 'git log --grep="关键词"',
            title: '按提交说明筛选',
            distinction: '匹配提交信息里的文字；再加 --author 可按作者筛选。',
            scenario: '找某个需求或修复相关的提交。',
            example: 'git log --oneline --grep="退款"',
          },
        ],
      },
    ],
    pitfall: 'git log 默认只看当前分支；别的分支上的提交要加 --all 或写成 branch 才能看到。',
  },

  branch: {
    id: 'branch',
    name: 'git branch',
    group: 'branch',
    tagline: '查看、创建与删除分支指针',
    summary:
      '分支本质上只是一个指向某个提交的可移动指针。git branch 用来查看、创建、删除或强制移动这些指针；它本身不会切换分支。',
    zone: '本地仓库 · 引用',
    params: [
      {
        id: 'branch-view',
        label: '查看分支',
        hint: '本地分支与远端跟踪分支',
        leaves: [
          {
            id: 'branch-list',
            syntax: 'git branch',
            title: '列出本地分支',
            distinction: '带 * 号的是当前所在分支。',
            scenario: '快速确认当前有哪些本地分支。',
            example: 'git branch',
          },
          {
            id: 'branch-all',
            syntax: 'git branch -a',
            title: '连远端跟踪分支一起列出',
            distinction: '会看到 remotes/origin/main 这类只读的远端引用。',
            scenario: '想确认远端有哪些分支时。',
            example: 'git branch -a',
          },
          {
            id: 'branch-vv',
            syntax: 'git branch -vv',
            title: '附带最新提交与上游关系',
            distinction: '显示每个分支指向的提交、跟踪的上游分支以及领先 / 落后情况。',
            scenario: '推送前确认当前分支有没有设置上游。',
            example: 'git branch -vv',
          },
        ],
      },
      {
        id: 'branch-manage',
        label: '创建与删除',
        hint: '只创建不切换，删除有两个档位',
        leaves: [
          {
            id: 'branch-new',
            syntax: 'git branch <名称>',
            title: '在当前提交处创建分支',
            distinction: '只新建指针，不切换过去；要立刻切过去用 git switch -c，或创建后 git switch。',
            scenario: '先占一个分支名，稍后再切过去时。',
            example: 'git branch hotfix/checkout',
          },
          {
            id: 'branch-d',
            syntax: 'git branch -d <名称>',
            title: '安全删除已合并分支',
            distinction: '如果分支有未合并的提交，Git 会拒绝删除，避免丢工作。',
            scenario: '功能分支已合并，清理本地分支。',
            example: 'git branch -d feature/gift-card',
          },
          {
            id: 'branch-D',
            syntax: 'git branch -D <名称>',
            title: '强制删除未合并分支',
            distinction: '（--delete --force）跳过未合并检查；被删分支独有的提交只能靠 reflog 找回。',
            scenario: '确认这个分支的实验彻底作废时。',
            example: 'git branch -D experiment/try-cache',
            caution: '强制删除前先确认分支上的提交没有别处引用，否则提交会变成「悬空对象」。',
            tone: 'danger',
          },
        ],
      },
      {
        id: 'branch-move',
        label: '移动 / 重命名',
        hint: '不改工作区，只改指针',
        leaves: [
          {
            id: 'branch-f',
            syntax: 'git branch -f <名称> <提交>',
            title: '强制把分支指针移到某个提交',
            distinction: '只移动本地分支引用，不切换也不改动工作区；常用来留一个「备用分支」指住旧位置。',
            scenario: '想在上探前先给当前提交留个书签。',
            example: 'git branch backup/before-reset HEAD',
          },
          {
            id: 'branch-m',
            syntax: 'git branch -m <旧名> <新名>',
            title: '重命名分支',
            distinction: '只改本地分支名，对应的上游跟踪配置通常会自动跟随。',
            scenario: '分支命名写错了、需要改正时。',
            example: 'git branch -m feature/gitcard feature/gift-card',
          },
        ],
      },
    ],
    pitfall: 'git branch <名称> 只创建不切换；创建完还要 git switch <名称>，否则下一个提交会落在原来的分支上。',
    cases: ['m1', 's3'],
  },

  switch: {
    id: 'switch',
    name: 'git switch',
    group: 'branch',
    tagline: '切换分支，或创建并切入新分支',
    summary:
      '专门用来切换分支的现代命令。相比旧的 git checkout，它只管分支切换，不会因为参数歧义顺手覆盖文件，更安全也更易读。',
    zone: 'HEAD / 工作区',
    params: [
      {
        id: 'switch-basic',
        label: '切换与创建',
        hint: '日常使用频率最高的四个写法',
        leaves: [
          {
            id: 'switch-existing',
            syntax: 'git switch <分支>',
            title: '切到已有分支',
            distinction: '把 HEAD 指向该分支并更新工作区文件；如果本地改动会冲突会直接拒绝。',
            scenario: '切回主分支、切到同事的分支查看代码时。',
            example: 'git switch main',
          },
          {
            id: 'switch-c',
            syntax: 'git switch -c <新分支>',
            title: '创建并切换过去',
            distinction: '等价于 git checkout -b；新分支从当前 HEAD 处创建。',
            scenario: '开始一个新功能或修复时。',
            example: 'git switch -c feature/gift-card',
          },
          {
            id: 'switch-c-start',
            syntax: 'git switch -c <新分支> <起点>',
            title: '从指定提交 / 分支创建并切换',
            distinction: '起点可以是分支名、提交号或 origin/main，不必先切过去再新建。',
            scenario: '基于远端最新主线开分支时。',
            example: 'git switch -c hotfix/refund origin/main',
          },
          {
            id: 'switch-dash',
            syntax: 'git switch -',
            title: '切回上一个分支',
            distinction: '和 shell 的 cd - 类似，在两个分支之间来回切换很方便。',
            scenario: '从功能分支临时切回主线检查，再迅速切回来。',
            example: 'git switch -',
          },
        ],
      },
      {
        id: 'switch-detach',
        label: '分离 HEAD 与对照',
        hint: '只读查看、以及和 checkout 的分工',
        leaves: [
          {
            id: 'switch-detach',
            syntax: 'git switch --detach <提交>',
            title: '进入分离 HEAD 状态',
            distinction: 'HEAD 直接指向某个提交而不是分支；此时的新提交没有分支指向，切走时容易「丢失」。',
            scenario: '临时查看旧版本、复现某个问题时。',
            example: 'git switch --detach HEAD~2',
            caution: '别在分离 HEAD 状态下直接开始写新功能；需要保留改动时先建分支。',
            tone: 'warn',
          },
          {
            id: 'switch-vs-checkout',
            syntax: 'git switch vs git checkout',
            title: 'switch 与 checkout 的分工',
            distinction: 'switch 只切分支；checkout 既能切分支又能恢复文件（git checkout -- <文件>），同一个词两种含义容易误操作。现在推荐 switch + restore 各管一事。',
            scenario: '写新命令时优先用 switch；看到旧教程里的 checkout 知道它等价于 switch 即可。',
            example: 'git switch main',
          },
        ],
      },
    ],
    pitfall: '工作区有未提交改动时 switch 可能被拒绝或被带走；切分支前先用 git status 看清，必要时先提交。',
    cases: ['m1'],
  },

  merge: {
    id: 'merge',
    name: 'git merge',
    group: 'branch',
    tagline: '把另一条分支的提交合入当前分支',
    summary:
      '把指定分支的改动整合进当前分支（HEAD 所在分支）。如果当前分支没有分叉，默认直接快进；有分叉时执行三方合并并生成一个有两个父提交的合并提交。',
    zone: '本地仓库 · 当前分支',
    params: [
      {
        id: 'merge-strategy',
        label: '合并方式',
        hint: '快进还是生成合并提交',
        leaves: [
          {
            id: 'merge-default',
            syntax: 'git merge <分支>',
            title: '默认：能快进就快进',
            distinction: '当前分支是对方祖先时，直接把分支指针前移，不产生 merge commit；否则做三方合并。',
            scenario: '日常合并功能分支。',
            example: 'git merge feature/gift-card',
          },
          {
            id: 'merge-no-ff',
            syntax: 'git merge --no-ff <分支>',
            title: '强制生成合并提交',
            distinction: '即使可以快进，也额外生成一个双父提交，保留「曾经存在过这条分支」的记录，方便整体回滚。',
            scenario: '团队要求保留功能分支历史、或需要用它做 release 标记时。',
            example: 'git merge --no-ff feature/gift-card -m "Merge gift card"',
          },
          {
            id: 'merge-ff-only',
            syntax: 'git merge --ff-only <分支>',
            title: '只允许快进，否则直接失败',
            distinction: '发现历史已经分叉就拒绝合并，不会悄悄产生一个合并提交，相当于一次安全检查。',
            scenario: '同步上游分支前，想确认本地没有偏离主线时。',
            example: 'git merge --ff-only origin/main',
          },
          {
            id: 'merge-squash',
            syntax: 'git merge --squash <分支>',
            title: '把对方改动压成一次待提交变更',
            distinction: '不生成合并提交、也不保留第二个父提交；改动停在暂存区，需要再 git commit。之后 Git 不会认为该分支已被合并。',
            scenario: '功能分支提交很碎，想压成一个干净提交合入时。',
            example: 'git merge --squash feature/gift-card',
            caution: '--squash 后分支的提交关系没有保留，后续再合并同一条分支容易重复冲突，用完通常要删除该分支。',
            tone: 'warn',
          },
        ],
      },
      {
        id: 'merge-resolve',
        label: '冲突处理',
        hint: '合并卡住时只有这几条路',
        leaves: [
          {
            id: 'merge-abort',
            syntax: 'git merge --abort',
            title: '放弃合并，回到合并前',
            distinction: '把工作区、暂存区和分支指针恢复到合并开始前的状态，冲突标记也会被清理。',
            scenario: '发现合错分支、或冲突太多不想现在处理时。',
            example: 'git merge --abort',
          },
          {
            id: 'merge-continue',
            syntax: 'git merge --continue',
            title: '解决冲突后继续完成合并',
            distinction: '需要先把冲突文件改好并 git add；随后会生成合并提交（也可用 git commit 收尾）。',
            scenario: '冲突逐个解决、全部标记已解决之后。',
            example: 'git merge --continue',
          },
          {
            id: 'merge-X',
            syntax: 'git merge -X ours / -X theirs <分支>',
            title: '冲突时自动偏向某一方',
            distinction: '只对「双方都改了同一处」的冲突块自动选边，不会丢弃另一方其它不冲突的改动。',
            scenario: '明确知道冲突时以哪边为准，例如合并锁文件或文档。',
            example: 'git merge -X theirs feature/gift-card',
            caution: '-X ours 不等于丢弃对方改动；要彻底丢弃整条分支请用别的方式，且务必看 diff 复核。',
            tone: 'warn',
          },
        ],
      },
    ],
    pitfall: '合并提交有多个父提交，之后要回滚它必须用 git revert -m 1 <合并提交>，直接 revert 会报错。',
    cases: ['m1', 'm2', 's3', 'f2'],
  },

  reset: {
    id: 'reset',
    name: 'git reset',
    group: 'undo',
    tagline: '移动分支指针，按力度决定要不要动暂存区和工作区',
    summary:
      '把当前分支（或 HEAD）指向另一个提交。配合 --soft / --mixed / --hard 决定是否同步重置暂存区和工作区；它改写的是「当前分支的历史」，已经推送的提交要慎用。',
    zone: '本地仓库 · 暂存区 · 工作区',
    params: [
      {
        id: 'reset-mode',
        label: '三档力度',
        hint: '改动最后落在哪里：暂存区、工作区，还是直接消失',
        leaves: [
          {
            id: 'reset-soft',
            syntax: 'git reset --soft <提交>',
            title: '只移动 HEAD / 分支指针',
            distinction: '暂存区和工作区完全不动：原提交的改动会留在暂存区，可以直接重新 commit，相当于把几个提交合并成一个。',
            scenario: '提交早了想重新组织提交，或想修改最近一次提交的内容时。',
            example: 'git reset --soft HEAD~2',
            tone: 'safe',
          },
          {
            id: 'reset-mixed',
            syntax: 'git reset --mixed <提交>',
            title: '移动指针 + 重置暂存区（默认）',
            distinction: '不写参数时就是它：改动不会丢，但会从暂存区退回工作区，需要重新 add。',
            scenario: '想把已暂存的改动拆开重新挑选时。',
            example: 'git reset HEAD~1',
          },
          {
            id: 'reset-hard',
            syntax: 'git reset --hard <提交>',
            title: '指针、暂存区、工作区全部回退',
            distinction: '工作区和暂存区被强制覆盖成目标提交的样子，未提交的改动会永久丢失；已提交但被甩掉的提交还能靠 reflog 找回。',
            scenario: '确定当前这轮改动全部不要，或要丢弃坏合并时。',
            example: 'git reset --hard HEAD^1',
            caution: '执行前先 git status 确认没有未提交的宝贵改动；它不可撤销，只能依赖 reflog 找回已提交部分。',
            tone: 'danger',
          },
        ],
      },
      {
        id: 'reset-target',
        label: '回退目标',
        hint: 'HEAD~ 与 HEAD^ 在合并提交上含义不同',
        leaves: [
          {
            id: 'reset-prev',
            syntax: 'HEAD~1 / HEAD^',
            title: '回到上一个提交',
            distinction: '在普通提交上两者等价；HEAD~2 表示往回第 2 个提交。',
            scenario: '撤销最近一次本地提交。',
            example: 'git reset --hard HEAD~1',
          },
          {
            id: 'reset-parent',
            syntax: 'HEAD^1 / HEAD^2',
            title: '指定合并提交的父提交',
            distinction: '在合并提交上，^1 是第一父（合并前所在的分支），^2 是被合进来的分支；HEAD^1 正是「撤销一次坏合并、回到合并前主线」的目标。',
            scenario: '合并提案刚提交完，想退回合并前的状态重新做。',
            example: 'git reset --hard HEAD^1',
          },
          {
            id: 'reset-any',
            syntax: '<提交号> / <分支名>',
            title: '回退到任意提交',
            distinction: '可以是短 SHA，也可以是 origin/main 之类的引用。',
            scenario: '恢复到某个已知的好版本。',
            example: 'git reset --hard 1a7c9e2',
          },
          {
            id: 'reset-head-file',
            syntax: 'git reset HEAD <文件>',
            title: '把文件从暂存区撤出',
            distinction: '不带 --hard 时，只把指定文件从暂存区移除，工作区的修改保留。',
            scenario: '误 add 了不该提交的文件时。',
            example: 'git reset HEAD .env',
          },
        ],
      },
      {
        id: 'reset-boundary',
        label: '边界与风险',
        hint: '什么时候不能用 reset',
        leaves: [
          {
            id: 'reset-pushed',
            syntax: '已推送后 reset 再 push',
            title: '需要强推，共享分支禁区',
            distinction: 'reset 让本地历史落后于远端，普通 push 会被拒绝；强推会改写别人已经拉取的历史。已推送的提交应改用 git revert。',
            scenario: '判断「这段历史是否已经共享」时。',
            example: 'git revert <提交>',
            caution: '模拟器中的 main 为保护分支，强推会被拒绝并记一次违规。',
            tone: 'danger',
          },
          {
            id: 'reset-during-merge',
            syntax: '合并冲突中 git reset --hard',
            title: '放弃整次合并',
            distinction: '合并中 --soft / --mixed 被禁用，--hard 会把工作区直接重置到目标提交，同时清掉合并状态。',
            scenario: '冲突太多，想彻底放弃这次合并时（也可用 merge --abort）。',
            example: 'git reset --hard HEAD',
          },
        ],
      },
    ],
    pitfall: 'reset --hard 会丢未提交的改动；已推送的提交不要 reset 后强推，用 revert 追加一个反向提交才安全。',
    cases: ['m1', 's1', 's2', 'f1', 'f3'],
  },

  revert: {
    id: 'revert',
    name: 'git revert',
    group: 'undo',
    tagline: '新增一个反向提交，抵消某次提交的改动',
    summary:
      '不删除、不改写已有历史，而是计算某次提交的反向改动并生成一个新提交。适合已经推送到共享分支的提交；回滚合并提交时必须用 -m 指定主线父提交。',
    zone: '本地仓库 · 追加历史',
    params: [
      {
        id: 'revert-target',
        label: '回滚对象',
        hint: '普通提交与合并提交写法不同',
        leaves: [
          {
            id: 'revert-commit',
            syntax: 'git revert <提交>',
            title: '回滚一个普通提交',
            distinction: '生成一个新提交，内容正好与目标提交相反；原提交仍在历史里。',
            scenario: '已推送的功能有问题，需要安全撤回时。',
            example: 'git revert e6c2d90',
          },
          {
            id: 'revert-merge',
            syntax: 'git revert -m 1 <合并提交>',
            title: '回滚合并提交：保留第一父那条线',
            distinction: '合并提交有两个父，-m 1 表示以第一父（合并时所在的主线）为基准，撤销被合进来的另一侧的改动；-m 2 则反向相反。',
            scenario: '误把整条功能分支合进 main 并已推送，需要整体撤回时。',
            example: 'git revert -m 1 b5a0c3f',
            caution: '-m 只对合并提交有效；对普通提交写 -m 会直接报错。',
            tone: 'warn',
          },
          {
            id: 'revert-head-n',
            syntax: 'HEAD / HEAD~1 / HEAD~2',
            title: '用相对引用指定提交',
            distinction: '可以回滚当前提交、上一个提交，或任意祖先。',
            scenario: '刚提交完发现错误，或要精确指定要撤的提交。',
            example: 'git revert HEAD',
          },
          {
            id: 'revert-revert',
            syntax: 'git revert <回滚提交>',
            title: '撤销一次回滚',
            distinction: '回滚提交本身也是普通提交，再 revert 它就能把功能恢复回来，同时完整保留来龙去脉。',
            scenario: '之前回滚的功能修好了，需要重新上线时。',
            example: 'git revert HEAD',
          },
        ],
      },
      {
        id: 'revert-batch',
        label: '批量与中断',
        hint: '一次回滚多个提交，以及冲突时怎么办',
        leaves: [
          {
            id: 'revert-no-commit',
            syntax: 'git revert --no-commit <A> <B> ...',
            title: '先不提交，合并成一次回滚',
            distinction: '把多个提交的反向改动一起应用到暂存区，最后只生成一个提交；避免历史里出现一串琐碎的 revert。',
            scenario: '快进发布了一串提交，要把它们一起撤回时。',
            example: 'git revert --no-commit HEAD HEAD~1 HEAD~2',
          },
          {
            id: 'revert-continue',
            syntax: 'git revert --continue',
            title: '解决冲突后继续',
            distinction: 'revert 过程中遇到冲突，改好并 git add 后执行，完成剩余步骤。',
            scenario: '回滚的提交与当前代码有冲突时。',
            example: 'git revert --continue',
          },
          {
            id: 'revert-abort',
            syntax: 'git revert --abort',
            title: '放弃本次回滚',
            distinction: '取消整个 revert 序列并把工作区恢复到操作前，不会留下半截改动。',
            scenario: '回滚过程中发现选错了提交或冲突难以处理时。',
            example: 'git revert --abort',
          },
        ],
      },
    ],
    pitfall: '回滚之后想重新引入同一段改动，直接 merge 旧分支通常没效果（Git 认为已合并过）；要先 revert 掉那次回滚提交，再合并修复分支。',
    cases: ['m2', 'm3', 'r1', 'r2', 'r3'],
  },

  reflog: {
    id: 'reflog',
    name: 'git reflog',
    group: 'undo',
    tagline: 'HEAD 的本地移动记录，误操作后的安全网',
    summary:
      '记录 HEAD 和分支引用在本地每次移动（commit、reset、switch、merge 等），即使提交已经不在任何分支上，也能从这里找到提交号恢复。',
    zone: '本地仓库 · HEAD 历史',
    params: [
      {
        id: 'reflog-view',
        label: '查看记录',
        hint: '找「刚才还在的那个提交」',
        leaves: [
          {
            id: 'reflog-head',
            syntax: 'git reflog',
            title: '查看 HEAD 的移动历史',
            distinction: '每行形如 HEAD@{2}: reset: moving to HEAD~1，包含操作类型与旧位置。',
            scenario: 'reset 或切分支后发现丢了东西，第一时间先看这里。',
            example: 'git reflog',
          },
          {
            id: 'reflog-branch',
            syntax: 'git reflog show <分支>',
            title: '查看某个分支的移动记录',
            distinction: '只看指定分支引用的变化，范围更小。',
            scenario: '定位某条分支被移动过的位置。',
            example: 'git reflog show main',
          },
        ],
      },
      {
        id: 'reflog-recover',
        label: '用它找回',
        hint: '从记录到恢复只差一条命令',
        leaves: [
          {
            id: 'reflog-reset-relative',
            syntax: 'git reset --hard HEAD@{1}',
            title: '回到上一次 HEAD 所在位置',
            distinction: 'HEAD@{1} 是上一步的头位置，适合刚做完 reset / merge 想立刻反悔。',
            scenario: '执行了错误的 reset 或合并，想马上撤销。',
            example: 'git reset --hard HEAD@{1}',
          },
          {
            id: 'reflog-reset-sha',
            syntax: 'git reset --hard <记录里的提交号>',
            title: '恢复到记录里的任意提交',
            distinction: '挑中某一行开头的短 SHA 即可；更稳妥的做法是先 git branch rescue <sha> 留住它，再决定怎么处理。',
            scenario: '被删分支的提交或旧版本需要找回时。',
            example: 'git branch rescue a1b2c3d',
          },
        ],
      },
      {
        id: 'reflog-limit',
        label: '边界',
        hint: '它不是万能的',
        leaves: [
          {
            id: 'reflog-local-only',
            syntax: '只在本地仓库',
            title: '不会随 push 上传',
            distinction: 'reflog 是本地日志，远端看不到；反过来，远端的历史也没有「本机 reflog」可查。',
            scenario: '评估找回操作是否可行时。',
            example: 'git reflog',
          },
          {
            id: 'reflog-expire',
            syntax: '过期与清理（默认约 90 天）',
            title: '超时后可能被 gc 清理',
            distinction: '未被引用的记录默认约 30 天过期、可达的约 90 天；过了时间或被 gc 清理后，悬空提交就找不回了。',
            scenario: '误删后应尽快恢复，不要等很久。',
            example: 'git reflog expire --dry-run',
            caution: '找回要趁早；确认恢复无误前不要执行激进的 gc。',
            tone: 'warn',
          },
        ],
      },
    ],
    pitfall: 'reflog 只记录本地引用移动，无法找回从未提交过的改动（比如没 add 就被 reset --hard 丢弃的文件内容）。',
    cases: ['s2', 'f3'],
  },

  remote: {
    id: 'remote',
    name: 'git remote',
    group: 'remote',
    tagline: '登记和管理远端仓库地址',
    summary:
      '给你的本地仓库关联一个或多个远程仓库，默认名字叫 origin。它只负责「地址簿」：查看地址、添加、修改或删除远端，真正传输数据靠 fetch 和 push。',
    zone: '本地配置 · 远端地址',
    params: [
      {
        id: 'remote-view',
        label: '查看',
        hint: '先确认远端到底指向哪',
        leaves: [
          {
            id: 'remote-v',
            syntax: 'git remote -v',
            title: '列出远端名称与地址',
            distinction: '同时显示 fetch 与 push 两个地址（它们可以不同）。',
            scenario: '克隆仓库后确认远端地址是否正确。',
            example: 'git remote -v',
          },
          {
            id: 'remote-show',
            syntax: 'git remote show origin',
            title: '查看某个远端的详细信息',
            distinction: '包含远端 URL、跟踪分支、本地分支与远端的领先 / 落后关系。',
            scenario: '想了解本地分支和远端对应关系时。',
            example: 'git remote show origin',
          },
        ],
      },
      {
        id: 'remote-manage',
        label: '增改删',
        hint: '地址变了怎么办',
        leaves: [
          {
            id: 'remote-add',
            syntax: 'git remote add <名称> <地址>',
            title: '添加一个远端',
            distinction: '约定第一个远端叫 origin，但名字只是别名，可以自定义。',
            scenario: '本地新建仓库后要关联 GitHub / 内网 Git 服务时。',
            example: 'git remote add origin git@gitatlas.local:acme/checkout.git',
          },
          {
            id: 'remote-set-url',
            syntax: 'git remote set-url <名称> <新地址>',
            title: '修改远端地址',
            distinction: '仓库迁移、切换 HTTPS / SSH 时使用，不影响已有提交历史。',
            scenario: '远端域名变更或要换协议时。',
            example: 'git remote set-url origin git@gitatlas.local:acme/checkout.git',
          },
          {
            id: 'remote-remove',
            syntax: 'git remote remove <名称>',
            title: '删除远端关联',
            distinction: '只删除本地的地址配置与对应的远端跟踪引用，不会影响服务器上的真实仓库。',
            scenario: '清理不再使用的远端时。',
            example: 'git remote remove old-origin',
          },
        ],
      },
    ],
    pitfall: 'origin 不是 Git 的关键字，只是默认的远端别名；换名字后 push / fetch 也要跟着改。',
  },

  fetch: {
    id: 'fetch',
    name: 'git fetch',
    group: 'remote',
    tagline: '把远端的最新提交取回来，但不动你的工作区',
    summary:
      '从远端下载本地还没有的提交和引用，更新 origin/* 这类远端跟踪分支。它不会合并，也不会修改你当前的分支和工作区文件，是最安全的同步方式。',
    zone: '远端 → 本地远端跟踪引用',
    params: [
      {
        id: 'fetch-scope',
        label: '取回范围',
        hint: '取全部还是某一个分支',
        leaves: [
          {
            id: 'fetch-default',
            syntax: 'git fetch',
            title: '取回默认远端的所有更新',
            distinction: '只更新 origin/* 引用，当前分支不动；之后可以用 git log origin/main 或 git diff 查看差异。',
            scenario: '推送前先确认远端有没有新提交。',
            example: 'git fetch',
          },
          {
            id: 'fetch-origin-branch',
            syntax: 'git fetch origin <分支>',
            title: '只取回指定分支',
            distinction: '范围更小，但常需要写完整引用，如 origin/main；拉下来的内容仍在 FETCH_HEAD / origin/main 里。',
            scenario: '只想同步某一条分支时。',
            example: 'git fetch origin main',
          },
          {
            id: 'fetch-all',
            syntax: 'git fetch --all',
            title: '取回所有远端',
            distinction: '仓库配置了多个远端时逐个更新。',
            scenario: '同时使用公司远端与个人 fork 时。',
            example: 'git fetch --all',
          },
          {
            id: 'fetch-prune',
            syntax: 'git fetch --prune',
            title: '顺便清理远端已删除的分支引用',
            distinction: '远端分支被删后，本地的 origin/xxx 默认还会留着；--prune 会把它们一起清掉，避免误以为分支还在。',
            scenario: '清理过远端分支后，想保持本地视图准确。',
            example: 'git fetch --prune',
          },
        ],
      },
      {
        id: 'fetch-vs-pull',
        label: '与 pull 的区别',
        hint: '先看清再合并，还是一步到位',
        leaves: [
          {
            id: 'fetch-manual-merge',
            syntax: 'git fetch + git merge origin/main',
            title: '分两步：先看再合',
            distinction: 'fetch 后可以先 diff / log 检查远端改了什么，再决定 merge 还是 rebase，冲突什么时候处理由你掌控。',
            scenario: '多人协作、想审阅远端改动后再整合时。',
            example: 'git fetch && git log --oneline HEAD..origin/main',
            tone: 'safe',
          },
          {
            id: 'fetch-vs-pull-command',
            syntax: 'git pull ≈ git fetch + git merge',
            title: 'pull 是一步到位',
            distinction: 'pull 会直接取回并合并（或按配置 rebase），冲突会立刻落到工作区；在冲突敏感的现场，先 fetch 更稳。',
            scenario: '个人小项目、确认远端没有意外改动时可以图省事。',
            example: 'git pull',
            caution: '本模拟器不执行 pull；请用 fetch + merge 的组合练习。',
            tone: 'warn',
          },
        ],
      },
    ],
    pitfall: 'fetch 完不会自动更新你的工作区，别忘了把 origin/main 合并进当前分支（或检查后决定后续操作）。',
    cases: ['m2', 'f2'],
  },

  push: {
    id: 'push',
    name: 'git push',
    group: 'remote',
    tagline: '把本地提交发布到远端分支',
    summary:
      '把本地分支上多出来的提交上传到远端，并更新远端分支。只有快进（远端没有你本地缺少的提交）才会被接受；改写历史后必须强推，而共享分支通常禁止强推。',
    zone: '本地仓库 → 远端',
    params: [
      {
        id: 'push-basic',
        label: '基础发布',
        hint: '推给谁、推哪个分支、是否记住上游',
        leaves: [
          {
            id: 'push-default',
            syntax: 'git push',
            title: '推送当前分支到已跟踪上游',
            distinction: '要求当前分支已经设置过 upstream；否则 Git 会提示你显式指定远端与分支。',
            scenario: '日常提交后发布到 origin/main 或自己的功能分支。',
            example: 'git push',
          },
          {
            id: 'push-u',
            syntax: 'git push -u origin <分支>',
            title: '首次推送并设置上游',
            distinction: '（--set-upstream）推送的同时把 origin/<分支> 记为该分支的上游，之后直接 git push 即可。',
            scenario: '新建分支第一次推送到远端时。',
            example: 'git push -u origin main',
          },
          {
            id: 'push-explicit',
            syntax: 'git push origin <本地分支>:<远端分支>',
            title: '指定远端与分支名',
            distinction: '冒号两边可以不同名，例如把本地 feature/x 推到远端 feature/y；只写一个名字表示两边同名。',
            scenario: '上游没配置，或需要推到不同命名的远端分支时。',
            example: 'git push origin main:main',
          },
        ],
      },
      {
        id: 'push-safety',
        label: '覆盖与安全检查',
        hint: '改写历史之后怎么推才安全',
        leaves: [
          {
            id: 'push-force-with-lease',
            syntax: 'git push --force-with-lease',
            title: '有条件强推',
            distinction: '只有远端仍停在你上次看到的位置时才允许覆盖；别人抢先推了新提交时会直接失败，避免覆盖他人工作。',
            scenario: '确实需要推送改写后的个人分支历史时。',
            example: 'git push --force-with-lease',
            caution: '它仍然是在改写远端历史，main 等共享分支禁止使用。',
            tone: 'warn',
          },
          {
            id: 'push-force',
            syntax: 'git push --force / -f',
            title: '无条件强推',
            distinction: '无论远端有没有别人的新提交都直接覆盖，可能让同事的提交彻底消失。',
            scenario: '几乎只应在完全私有的备用分支上使用。',
            example: 'git push --force',
            caution: '模拟器里对 main 强推会被保护分支拒绝并记录违规；团队项目优先选 revert 而不是强推。',
            tone: 'danger',
          },
          {
            id: 'push-dry-run',
            syntax: 'git push --dry-run',
            title: '预演这次推送',
            distinction: '只显示将会发生什么，不真正上传；适合确认推送范围与是否会被拒绝。',
            scenario: '不确定会推哪些提交、或担心触发保护规则时。',
            example: 'git push --dry-run',
          },
          {
            id: 'push-rejected',
            syntax: '非快进被拒绝（non-fast-forward）',
            title: '远端有你没有的提交',
            distinction: '说明别人先推了新内容；正确做法是先 fetch，再 merge（或 revert 回滚）整合后再普通 push。',
            scenario: '推送报错 rejected 时。',
            example: 'git fetch && git merge origin/main',
            caution: '不要条件反射地加 --force 解决 rejected，那会覆盖别人的提交。',
            tone: 'warn',
          },
        ],
      },
    ],
    pitfall: '推送前先 git status 确认领先/落后：落后时直接 push 会被拒绝；已被拒绝时先 fetch 再整合，而不是强推。',
    cases: ['m1', 'r1', 'f1', 'f2', 'f3'],
  },
};

/* -------------------------------------------------------------------------- */
/* 知识图谱：节点坐标与关系边                                                   */
/* -------------------------------------------------------------------------- */

export interface GraphPosition {
  x: number;
  y: number;
}

/** 图谱画布尺寸（viewBox 坐标系，与 KnowledgeGraph.tsx 保持一致） */
export const GRAPH_VIEW = { width: 1180, height: 660 } as const;

/** 节点中心坐标：按「观察 → 主干 → 分支 → 撤销 → 远程」的阅读顺序排布 */
export const GRAPH_POSITIONS: Record<CommandId, GraphPosition> = {
  diff: { x: 95, y: 110 },
  status: { x: 285, y: 110 },
  log: { x: 500, y: 110 },
  remote: { x: 1030, y: 110 },
  init: { x: 85, y: 250 },
  add: { x: 285, y: 250 },
  commit: { x: 500, y: 250 },
  push: { x: 1030, y: 250 },
  branch: { x: 640, y: 410 },
  switch: { x: 790, y: 410 },
  merge: { x: 945, y: 410 },
  revert: { x: 310, y: 590 },
  reset: { x: 580, y: 590 },
  reflog: { x: 850, y: 590 },
  fetch: { x: 1060, y: 480 },
};

/** 关系类型：决定连线颜色、线型与是否带箭头 */
export type EdgeKind = 'flow' | 'branch' | 'remote' | 'undo' | 'observe' | 'danger' | 'contrast';

export interface EdgeKindMeta {
  id: EdgeKind;
  label: string;
  desc: string;
  directed: boolean;
}

export const EDGE_KINDS: EdgeKindMeta[] = [
  { id: 'flow', label: '主流程', desc: '从工作区到远端的提交主链路', directed: true },
  { id: 'branch', label: '分支与合并', desc: '创建、切换与整合分支', directed: true },
  { id: 'remote', label: '远程同步', desc: '与 origin 之间的取回与推送', directed: true },
  { id: 'undo', label: '撤销与恢复', desc: '回退或抵消已有提交', directed: true },
  { id: 'observe', label: '观察 / 诊断', desc: '只读命令，用来确认状态', directed: false },
  { id: 'contrast', label: '易混对比', desc: '经常被放在一起比较的两条命令', directed: false },
  { id: 'danger', label: '高风险组合', desc: '这样做可能破坏共享历史', directed: true },
];

export interface GraphEdge {
  id: string;
  from: CommandId;
  to: CommandId;
  kind: EdgeKind;
  /** 完整说明：出现在选中后的关系列表里 */
  label: string;
  /** 画布上的短标签：选中节点时贴在连线旁 */
  short: string;
  /** bow: 向右外侧绕行的弧线；elbow: 绕过节点后折线上行 */
  route?: 'bow' | 'elbow';
}

export const GRAPH_EDGES: GraphEdge[] = [
  // 主流程
  { id: 'init-add', from: 'init', to: 'add', kind: 'flow', label: '初始化仓库后，开始把文件放进暂存区', short: '先 init' },
  { id: 'add-commit', from: 'add', to: 'commit', kind: 'flow', label: '把暂存区的内容写成一次提交', short: '暂存 → 提交' },
  { id: 'commit-push', from: 'commit', to: 'push', kind: 'flow', label: '把本地提交发布到远端', short: '推送发布' },
  { id: 'merge-push', from: 'merge', to: 'push', kind: 'flow', label: '把合并结果发布到远端', short: '发布合并结果' },

  // 分支与合并
  { id: 'commit-branch', from: 'commit', to: 'branch', kind: 'branch', label: '从当前提交分出一个新分支', short: '分出新分支' },
  { id: 'branch-switch', from: 'branch', to: 'switch', kind: 'branch', label: '创建分支后切过去', short: '创建后切换' },
  { id: 'switch-merge', from: 'switch', to: 'merge', kind: 'branch', label: '先切回目标分支，再执行合并', short: '切回再合并' },
  { id: 'commit-merge', from: 'commit', to: 'merge', kind: 'branch', label: '把另一条分支的提交合入当前分支', short: '合入当前分支' },

  // 远程
  { id: 'remote-push', from: 'remote', to: 'push', kind: 'remote', label: '登记远端地址后，才能向它推送', short: '登记远端' },
  { id: 'remote-fetch', from: 'remote', to: 'fetch', kind: 'remote', label: 'fetch 从登记好的远端取回引用', short: '取回引用', route: 'bow' },
  { id: 'fetch-merge', from: 'fetch', to: 'merge', kind: 'remote', label: '把取回的远端更新合并进当前分支', short: '合入远端更新' },
  { id: 'push-fetch', from: 'push', to: 'fetch', kind: 'contrast', label: 'push 上传提交，fetch 下载引用；fetch 不改工作区', short: '上传 vs 下载' },

  // 撤销
  { id: 'commit-reset', from: 'commit', to: 'reset', kind: 'undo', label: '移动分支指针，改写当前分支的历史', short: '移动指针' },
  { id: 'commit-revert', from: 'commit', to: 'revert', kind: 'undo', label: '追加一个反向提交，不改写已有历史', short: '反向提交' },
  { id: 'reset-revert', from: 'reset', to: 'revert', kind: 'contrast', label: 'reset 改写历史，revert 追加历史', short: '改写 vs 追加' },
  { id: 'reflog-reset', from: 'reflog', to: 'reset', kind: 'observe', label: 'reset 失手后，用 reflog 找回被移走的 HEAD', short: '找回旧 HEAD' },

  // 观察
  { id: 'diff-add', from: 'diff', to: 'add', kind: 'observe', label: '看清工作区改了什么，再决定怎么 add', short: '看差异' },
  { id: 'status-add', from: 'status', to: 'add', kind: 'observe', label: '看哪些改动还没暂存', short: '看状态' },
  { id: 'log-commit', from: 'log', to: 'commit', kind: 'observe', label: '查看提交历史与拓扑', short: '看历史' },

  // 高风险
  { id: 'reset-push', from: 'reset', to: 'push', kind: 'danger', label: '已推送的提交 reset 后再 push，需要强推并改写共享历史', short: '需要强推', route: 'elbow' },
];

/* -------------------------------------------------------------------------- */
/* 查询辅助                                                                     */
/* -------------------------------------------------------------------------- */

const COMMAND_INDEX = new Map<string, CommandDoc>(Object.values(COMMANDS).map((doc) => [doc.id, doc]));

/** 按 id 取命令文档；不存在的 id 返回 undefined */
export function getCommand(id: string | null | undefined): CommandDoc | undefined {
  if (!id) return undefined;
  return COMMAND_INDEX.get(id);
}

/** 取命令分组元信息 */
export function getGroup(id: CommandGroupId): CommandGroup {
  return COMMAND_GROUPS.find((group) => group.id === id) ?? COMMAND_GROUPS[0];
}

/** 所有可选参数节点总数（用于首页数据统计） */
export const TOTAL_PARAM_LEAVES = Object.values(COMMANDS).reduce(
  (sum, doc) => sum + doc.params.reduce((inner, group) => inner + group.leaves.length, 0),
  0,
);

/** 按学习顺序排列的全部命令 */
export const ORDERED_COMMANDS: CommandDoc[] = COMMAND_IDS.map((id) => COMMANDS[id]);

/** 与某个命令相连的关系边（含入边与出边） */
export function edgesOf(id: CommandId): GraphEdge[] {
  return GRAPH_EDGES.filter((edge) => edge.from === id || edge.to === id);
}

/** 某个 id 的邻居集合（用于选中高亮） */
export function neighborsOf(id: CommandId): Set<CommandId> {
  const set = new Set<CommandId>();
  for (const edge of GRAPH_EDGES) {
    if (edge.from === id) set.add(edge.to);
    if (edge.to === id) set.add(edge.from);
  }
  return set;
}
