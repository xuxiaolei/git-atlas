/**
 * GitAtlas 纯 TypeScript Git 模拟器。
 * 覆盖事故现场（合并 / 回滚 / 重置 / 强制推送）所需命令：status / log / diff（摘要）/ reflog / branch /
 * switch / checkout / merge / reset / revert / commit / add / push / fetch / remote / help。
 * 所有状态变更都发生在克隆后的状态上；命令失败不会留下半截修改。
 */
import {
  cloneState,
  type CommandResult,
  type Commit,
  type CommitTone,
  type Conflict,
  type ConflictSpec,
  type EngineHooks,
  type FileMap,
  type GitState,
  type MergeState,
} from './model';
import {
  aheadBehind,
  allRefTips,
  branchHead,
  branchNameFromRef,
  changedPathsOfCommit,
  collectReachable,
  currentBranch,
  decorationsFor,
  diffPaths,
  firstParentChain,
  generationOf,
  headSha,
  isAncestor,
  isWorkingTreeDirty,
  localBranchRef,
  mergeBase,
  resolveRevision,
  sameTree,
  sortCommitsForLog,
  subjectOf,
  trackingRef,
  treeOf,
} from './revisions';

export const REMOTE_NAME = 'origin';
export const REMOTE_LABEL = 'gitatlas.local:acme/checkout.git';
const SELF_AUTHOR = '你（GitAtlas 学员）';

export const SUPPORTED_COMMANDS = [
  'status',
  'log',
  'diff',
  'reflog',
  'branch',
  'switch',
  'checkout',
  'merge',
  'reset',
  'revert',
  'commit',
  'add',
  'push',
  'fetch',
  'remote',
] as const;

const HELP_TEXT = `GitAtlas 模拟器支持的命令：

  查看现场
    git status                         查看分支、暂存区、冲突与领先/落后
    git log --oneline --all            查看全部提交与引用（拓扑图见左侧）
    git log --first-parent --oneline   只看主线第一父链
    git reflog                         查看 HEAD 的移动记录（找回被 reset 移走的提交；HEAD@{1} 即上一次 HEAD 的位置）
    git diff [--staged]                查看文件改动摘要
    git branch [-a]                    查看本地/远端分支
    git remote -v                      查看远端地址

  移动与分支
    git switch <branch>                切换分支
    git switch -c <branch> [start]     新建并切换（可用 checkout -b）
    git branch <name>                  在 HEAD 处新建分支
    git branch -f <name> <rev>         强制移动分支（备用分支常用）

  合并与修复
    git merge <branch> [--no-ff] [-m msg]
    git merge --abort | --continue
    git reset [--soft|--mixed|--hard] <rev>   （rev 可写 HEAD~1 / HEAD@{1} / ORIG_HEAD / 短 SHA）
    git revert [-m N] [-n] <rev> [...]
    git commit -m "message"
    git add <path|.|-A>

  远端
    git fetch                          取回远端引用（更新 origin/*，不动工作区）
    git push [origin <branch>]         普通推送；仅快进时被接受
    git push --force-with-lease [=ref:sha] [origin <branch>]
                                       个人分支改写历史时使用；先校验远端是否仍是你上次看到的状态
    （受保护分支拒绝任何强推；部分演练仓库要求改写历史必须带 lease，裸 --force 会被策略拒绝）

说明：命令在隔离的浏览器状态机中运行，不会触碰真实仓库；git log --graph 的拓扑请在左侧面板查看。
输入 clear 清屏。`;

class GitError extends Error {
  violation?: string;
  constructor(message: string, violation?: string) {
    super(message);
    this.violation = violation;
  }
}

interface HandlerResult {
  state: GitState;
  tone: 'success' | 'warn' | 'info';
  output: string;
}

function fail(message: string): never {
  throw new GitError(message);
}

/** 简易 shell 分词：支持单/双引号与反斜杠转义 */
export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let hasContent = false;

  for (const ch of input) {
    if (escaped) {
      current += ch;
      escaped = false;
      hasContent = true;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      hasContent = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      hasContent = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasContent = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasContent) {
        tokens.push(current);
        current = '';
        hasContent = false;
      }
      continue;
    }
    current += ch;
    hasContent = true;
  }
  if (quote) throw new GitError('命令解析失败：引号没有闭合。示例：git commit -m "完成合并"');
  if (escaped) current += '\\';
  if (hasContent) tokens.push(current);
  return tokens;
}

/* -------------------------------------------------------------------------- */
/* 内部工具                                                                    */
/* -------------------------------------------------------------------------- */

function cloneFiles(files: FileMap): FileMap {
  return { ...files };
}

function updateHead(s: GitState, sha: string): void {
  if (s.head.type === 'branch') s.refs[s.head.ref] = sha;
  else s.head = { type: 'detached', sha };
}

function appendReflog(s: GitState, sha: string, message: string): void {
  s.reflog.unshift({ sha, message });
}

function nextSha(s: GitState, message: string, parents: string[]): string {
  const seed = `${s.commitOrder.length}|${message}|${parents.join(',')}|${Object.keys(s.commits).length}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let candidate = (hash >>> 0).toString(16).padStart(8, '0').slice(0, 7);
  let salt = 1;
  while (s.commits[candidate]) {
    let h = hash ^ (salt * 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    candidate = (h >>> 0).toString(16).padStart(8, '0').slice(0, 7);
    salt += 1;
  }
  return candidate;
}

function laneForBranch(branch: string | null, hooks: EngineHooks = {}): number {
  const home = hooks.homeBranch ?? 'main';
  return !branch || branch === home ? 0 : 1;
}

function toneForMessage(message: string): CommitTone {
  return /^revert\b/i.test(subjectOf(message)) ? 'revert' : 'normal';
}

function makeCommit(
  s: GitState,
  input: {
    message: string;
    parents: string[];
    tree: FileMap;
    lane: number;
    tone?: CommitTone;
    author?: string;
    date?: string;
  },
): Commit {
  const sha = nextSha(s, input.message, input.parents);
  const commit: Commit = {
    sha,
    message: input.message,
    parents: input.parents,
    tree: cloneFiles(input.tree),
    lane: input.lane,
    author: input.author ?? SELF_AUTHOR,
    date: input.date ?? '刚刚',
    tone: input.tone ?? toneForMessage(input.message),
  };
  s.commits[sha] = commit;
  s.commitOrder.push(sha);
  return commit;
}

function requireCleanForTravel(s: GitState): void {
  if (s.merge) {
    if (s.merge.conflicts.length > 0) {
      fail('error: 当前合并还有未解决的冲突。\n请先解决冲突并提交，或运行 git merge --abort 中止合并。');
    }
    fail('error: 当前合并尚未提交。\n请先运行 git commit 完成合并，或运行 git merge --abort 中止合并。');
  }
  if (isWorkingTreeDirty(s)) {
    const paths = new Set<string>();
    for (const d of diffPaths(treeOf(s, headSha(s)), s.stage)) paths.add(d.path);
    for (const d of diffPaths(s.stage, s.working)) paths.add(d.path);
    fail(
      `error: 本地有未提交的改动，切换或合并前请先处理：\n${[...paths].map((p) => `    ${p}`).join('\n')}\n` +
        '可以先用 git stash 暂存（当前模拟器暂未开放 stash），或先提交；也可以先 git reset --hard 回到干净状态（会丢掉未提交改动）。',
    );
  }
}

function formattedDiffSummary(from: FileMap, to: FileMap): string {
  const changes = diffPaths(from, to);
  if (changes.length === 0) return '';
  return changes
    .map((d) => {
      const mark = d.kind === 'added' ? 'A' : d.kind === 'deleted' ? 'D' : 'M';
      return ` ${mark} ${d.path}`;
    })
    .join('\n');
}

/* -------------------------------------------------------------------------- */
/* status / log / diff / reflog                                                */
/* -------------------------------------------------------------------------- */

function cmdStatus(s: GitState): HandlerResult {
  const lines: string[] = [];
  const branch = currentBranch(s);
  if (branch) {
    lines.push(`On branch ${branch}`);
    const ab = aheadBehind(s, branch);
    if (ab) {
      const upstream = `${REMOTE_NAME}/${branch}`;
      if (ab.ahead === 0 && ab.behind === 0) {
        lines.push(`Your branch is up to date with '${upstream}'.`);
      } else if (ab.ahead > 0 && ab.behind === 0) {
        lines.push(
          `Your branch is ahead of '${upstream}' by ${ab.ahead} commit${ab.ahead === 1 ? '' : 's'}.`,
          '  (use "git push" to publish your local commits)',
        );
      } else if (ab.behind > 0 && ab.ahead === 0) {
        lines.push(
          `Your branch is behind '${upstream}' by ${ab.behind} commit${ab.behind === 1 ? '' : 's'}, and can be fast-forwarded.`,
          '  (use "git pull" to update your local branch)',
        );
      } else {
        lines.push(
          `Your branch and '${upstream}' have diverged,`,
          `and have ${ab.ahead} and ${ab.behind} different commits each, respectively.`,
          '  (use "git pull" if you want to integrate the remote branch with yours)',
        );
      }
    }
  } else {
    lines.push(`HEAD detached at ${headSha(s).slice(0, 7)}`);
  }
  lines.push('');

  const conflicts = s.merge?.conflicts ?? [];
  const conflictPaths = new Set(conflicts.map((c) => c.path));

  if (s.merge) {
    if (conflicts.length > 0) {
      lines.push(
        'You have unmerged paths.',
        '  (fix conflicts and run "git commit")',
        '  (use "git merge --abort" to abort the merge)',
        '',
        'Unmerged paths:',
        '  (use "git add <file>..." to mark resolution)',
      );
      for (const c of conflicts) lines.push(`\tboth modified:   ${c.path}`);
      lines.push('');
    } else {
      lines.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '');
    }
  }

  const headTree = treeOf(s, headSha(s));
  const staged = diffPaths(headTree, s.stage).filter((d) => !conflictPaths.has(d.path));
  if (staged.length > 0) {
    lines.push('Changes to be committed:', '  (use "git restore --staged <file>..." to unstage)');
    for (const d of staged) {
      const label = d.kind === 'added' ? 'new file' : d.kind === 'deleted' ? 'deleted' : 'modified';
      lines.push(`\t${label}:   ${d.path}`);
    }
    lines.push('');
  }

  const unstaged = diffPaths(s.stage, s.working).filter((d) => !conflictPaths.has(d.path));
  if (unstaged.length > 0) {
    lines.push(
      'Changes not staged for commit:',
      '  (use "git add <file>..." to update what will be committed)',
      '  (use "git restore <file>..." to discard changes in working directory)',
    );
    for (const d of unstaged) {
      const label = d.kind === 'added' ? 'new file' : d.kind === 'deleted' ? 'deleted' : 'modified';
      lines.push(`\t${label}:   ${d.path}`);
    }
    lines.push('');
  }

  if (!s.merge && staged.length === 0 && unstaged.length === 0) {
    lines.push('nothing to commit, working tree clean');
  } else if (conflicts.length > 0 && staged.length === 0) {
    lines.push('no changes added to commit (use "git add" and/or "git commit -a")');
  } else if (staged.length === 0 && unstaged.length > 0) {
    lines.push('no changes added to commit (use "git add" and/or "git commit -a")');
  }

  return { state: s, tone: 'success', output: lines.join('\n') };
}

function formatLogDecorations(state: GitState, sha: string): string {
  const decos = decorationsFor(state, sha);
  return decos.length > 0 ? ` (${decos.join(', ')})` : '';
}

function cmdLog(s: GitState, args: string[]): HandlerResult {
  let oneline = false;
  let graph = false;
  let all = false;
  let firstParent = false;
  let limit: number | null = null;
  const revs: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--oneline') oneline = true;
    else if (arg === '--graph') graph = true;
    else if (arg === '--all') all = true;
    else if (arg === '--first-parent') firstParent = true;
    else if (arg.startsWith('--decorate')) continue;
    else if (arg === '-n' || arg === '--max-count') {
      const next = args[i + 1];
      if (!next || !/^\d+$/.test(next)) fail('error: git log 的 -n 需要一个数字，例如 git log --oneline -n 5');
      limit = Number(next);
      i += 1;
    } else if (/^-n\d+$/.test(arg)) {
      limit = Number(arg.slice(2));
    } else if (arg.startsWith('--max-count=')) {
      limit = Number(arg.split('=')[1]);
    } else if (/^-\d+$/.test(arg)) {
      limit = Number(arg.slice(1));
    } else if (arg.startsWith('--')) {
      // 模拟器：忽略颜色、日期等展示选项，保留核心信息
      continue;
    } else if (arg.startsWith('-')) {
      continue;
    } else {
      revs.push(arg);
    }
  }

  let shas: string[];
  if (firstParent) {
    const tip = revs[0] ? resolveRevision(s, revs[0]) : headSha(s);
    if (!tip) fail(`fatal: ambiguous argument '${revs[0]}': unknown revision`);
    const chain = firstParentChain({ ...s, head: { type: 'detached', sha: tip } });
    shas = chain;
  } else if (all) {
    shas = sortCommitsForLog(s, collectReachable(s.commits, allRefTips(s)));
  } else if (revs.length > 0) {
    const tips: string[] = [];
    for (const rev of revs) {
      const sha = resolveRevision(s, rev);
      if (!sha) fail(`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`);
      tips.push(sha);
    }
    shas = sortCommitsForLog(s, collectReachable(s.commits, tips));
  } else {
    shas = sortCommitsForLog(s, collectReachable(s.commits, [headSha(s)]));
  }

  if (limit !== null) shas = shas.slice(0, Math.max(0, limit));

  const lines: string[] = [];
  if (graph) {
    lines.push('提示：终端为简化输出，提交拓扑请以左侧「分支拓扑」为准。以下为提交列表：');
  }

  if (oneline || graph) {
    for (const sha of shas) {
      const commit = s.commits[sha];
      if (!commit) continue;
      lines.push(`${sha}${formatLogDecorations(s, sha)} ${subjectOf(commit.message)}`);
    }
  } else {
    shas.forEach((sha, index) => {
      const commit = s.commits[sha];
      if (!commit) return;
      if (index > 0) lines.push('');
      const decos = decorationsFor(s, sha);
      lines.push(`commit ${sha}${decos.length > 0 ? ` (${decos.join(', ')})` : ''}`);
      lines.push(`Author: ${commit.author}`);
      lines.push(`Date:   ${commit.date}`);
      lines.push('');
      lines.push(`    ${commit.message.replace(/\n/g, '\n    ')}`);
    });
  }

  if (shas.length === 0) return { state: s, tone: 'info', output: '当前没有任何提交。' };
  return { state: s, tone: 'success', output: lines.join('\n') };
}

function cmdDiff(s: GitState, args: string[]): HandlerResult {
  const staged = args.includes('--staged') || args.includes('--cached');
  const source = staged ? treeOf(s, headSha(s)) : s.stage;
  const target = staged ? s.stage : s.working;
  const lines: string[] = [];
  if (s.merge && s.merge.conflicts.length > 0 && !staged) {
    for (const c of s.merge.conflicts) {
      lines.push(`diff --git a/${c.path} b/${c.path}`, `--- a/${c.path}`, `+++ b/${c.path}`, c.markerContent);
    }
    return { state: s, tone: 'info', output: lines.join('\n') };
  }
  const changes = diffPaths(source, target);
  if (changes.length === 0) {
    return { state: s, tone: 'info', output: staged ? '暂存区相对 HEAD 没有差异。' : '工作区相对暂存区没有差异。' };
  }
  for (const d of changes) {
    lines.push(`diff --git a/${d.path} b/${d.path}`);
    lines.push(`--- ${d.kind === 'added' ? '/dev/null' : `a/${d.path}`}`);
    lines.push(`+++ ${d.kind === 'deleted' ? '/dev/null' : `b/${d.path}`}`);
    const before = (source[d.path] ?? '').split('\n');
    const after = (target[d.path] ?? '').split('\n');
    for (const line of before) if (line !== '') lines.push(`-${line}`);
    for (const line of after) if (line !== '') lines.push(`+${line}`);
    lines.push('');
  }
  return { state: s, tone: 'success', output: lines.join('\n').trimEnd() };
}

function cmdReflog(s: GitState): HandlerResult {
  if (s.reflog.length === 0) return { state: s, tone: 'info', output: 'reflog 为空。' };
  const lines = s.reflog.map((entry, index) => `${entry.sha} HEAD@{${index}}: ${entry.message}`);
  return { state: s, tone: 'success', output: lines.join('\n') };
}

/* -------------------------------------------------------------------------- */
/* branch / switch / checkout                                                  */
/* -------------------------------------------------------------------------- */

function validBranchName(name: string): boolean {
  return /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/.test(name) && !name.endsWith('/') && !name.endsWith('.lock') && !name.includes('..');
}

function cmdBranch(s: GitState, args: string[]): HandlerResult {
  const flags = args.filter((a) => a.startsWith('-'));
  const positionals = args.filter((a) => !a.startsWith('-'));
  const showAll = flags.includes('-a') || flags.includes('--all');
  const showRemote = flags.includes('-r') || flags.includes('--remotes');
  const force = flags.includes('-f') || flags.includes('--force');
  const remove = flags.includes('-d') || flags.includes('-D');
  const verbose = flags.some((f) => f === '-v' || f === '-vv' || f === '--verbose');
  const current = currentBranch(s);

  if (positionals.length === 0) {
    const lines: string[] = [];
    if (!showRemote) {
      for (const name of Object.keys(s.refs).filter((key) => key.startsWith('refs/heads/')).map(branchNameFromRef).sort()) {
        const sha = s.refs[localBranchRef(name)];
        if (!sha) continue;
        const prefix = name === current ? '* ' : '  ';
        lines.push(verbose ? `${prefix}${name} ${sha} ${subjectOf(s.commits[sha]?.message ?? '')}` : `${prefix}${name}`);
      }
    }
    if (showAll || showRemote) {
      for (const key of Object.keys(s.refs).filter((item) => item.startsWith('refs/remotes/')).sort()) {
        const sha = s.refs[key];
        const label = `remotes/${key.slice('refs/remotes/'.length)}`;
        lines.push(verbose ? `  ${label} ${sha} ${subjectOf(s.commits[sha]?.message ?? '')}` : `  ${label}`);
      }
    }
    return { state: s, tone: 'info', output: lines.join('\n') || '没有任何分支。' };
  }

  if (remove) {
    const name = positionals[0];
    if (name === current) fail(`error: Cannot delete branch '${name}' checked out in the workspace`);
    const key = localBranchRef(name);
    const sha = s.refs[key];
    if (!sha) fail(`error: branch '${name}' not found.`);
    delete s.refs[key];
    return { state: s, tone: 'success', output: `Deleted branch ${name} (was ${sha}).` };
  }

  if (force) {
    const name = positionals[0];
    const startExpr = positionals[1] ?? 'HEAD';
    if (!name || !validBranchName(name)) fail(`fatal: '${name ?? ''}' is not a valid branch name.`);
    const startSha = resolveRevision(s, startExpr);
    if (!startSha) fail(`fatal: not a valid object name: '${startExpr}'.`);
    s.refs[localBranchRef(name)] = startSha;
    return {
      state: s,
      tone: 'success',
      output: `分支 ${name} 已移动到 ${startSha} ${subjectOf(s.commits[startSha].message)}。`,
    };
  }

  const name = positionals[0];
  if (!validBranchName(name)) fail(`fatal: '${name}' is not a valid branch name.`);
  if (s.refs[localBranchRef(name)]) fail(`fatal: a branch named '${name}' already exists.`);
  const sha = headSha(s);
  s.refs[localBranchRef(name)] = sha;
  return {
    state: s,
    tone: 'success',
    output: `已创建分支 ${name}，指向 ${sha} ${subjectOf(s.commits[sha].message)}。`,
  };
}

function cmdSwitch(s: GitState, args: string[], aliasCheckout = false): HandlerResult {
  let create = false;
  const positionals: string[] = [];
  for (const arg of args) {
    if (arg === '-c' || arg === '-C' || arg === '--create') create = true;
    else if (aliasCheckout && arg === '-b') create = true;
    else if (arg === '--no-guess' || arg === '--discard-changes') continue;
    else if (arg.startsWith('-')) fail(`error: 不支持的选项 '${arg}'。使用 git switch <branch> 或 git switch -c <new-branch>。`);
    else positionals.push(arg);
  }

  if (create) {
    const name = positionals[0];
    if (!name || !validBranchName(name)) fail("fatal: 请提供合法的分支名，例如 git switch -c feature/gift-card");
    if (s.refs[localBranchRef(name)]) fail(`fatal: a branch named '${name}' already exists.`);
    const startExpr = positionals[1];
    const startSha = startExpr ? resolveRevision(s, startExpr) : headSha(s);
    if (!startSha) fail(`fatal: invalid reference: ${startExpr}`);
    requireCleanForTravel(s);
    s.refs[localBranchRef(name)] = startSha;
    s.head = { type: 'branch', ref: localBranchRef(name) };
    s.working = cloneFiles(treeOf(s, startSha));
    s.stage = cloneFiles(treeOf(s, startSha));
    return {
      state: s,
      tone: 'success',
      output: `Switched to a new branch '${name}'\n（分支 ${name} 指向 ${startSha.slice(0, 7)}，工作区已同步）`,
    };
  }

  const name = positionals[0];
  if (!name) fail('fatal: 请指定要切换的分支名，例如 git switch main');
  const targetSha = s.refs[localBranchRef(name)];
  if (!targetSha) fail(`fatal: invalid reference: ${name}`);
  if (currentBranch(s) === name) return { state: s, tone: 'info', output: `Already on '${name}'` };
  requireCleanForTravel(s);
  s.head = { type: 'branch', ref: localBranchRef(name) };
  s.working = cloneFiles(treeOf(s, targetSha));
  s.stage = cloneFiles(treeOf(s, targetSha));
  return { state: s, tone: 'success', output: `Switched to branch '${name}'\n（HEAD 现在指向 ${targetSha.slice(0, 7)} ${subjectOf(s.commits[targetSha].message)}）` };
}

/* -------------------------------------------------------------------------- */
/* merge                                                                       */
/* -------------------------------------------------------------------------- */

interface TreeMergeResult {
  cleanTree: FileMap;
  workingTree: FileMap;
  conflicts: Conflict[];
}

function blockForMarker(text: string | null): string {
  if (text === null || text === '') return '';
  return text.endsWith('\n') ? text : `${text}\n`;
}

function buildConflict(path: string, base: string | null, ours: string | null, theirs: string | null, theirsLabel: string): Conflict {
  const markerContent = `<<<<<<< HEAD\n${blockForMarker(ours)}=======\n${blockForMarker(theirs)}>>>>>>> ${theirsLabel}\n`;
  return { path, base, ours, theirs, theirsLabel, markerContent };
}

/** 文件级三方合并：能自动合并的自动合并，双边都改且不同的记为冲突 */
function mergeTrees(base: FileMap, ours: FileMap, theirs: FileMap, theirsLabel: string): TreeMergeResult {
  const cleanTree: FileMap = {};
  const workingTree: FileMap = {};
  const conflicts: Conflict[] = [];
  const paths = [...new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])].sort();
  for (const path of paths) {
    const b = base[path] ?? null;
    const o = ours[path] ?? null;
    const t = theirs[path] ?? null;
    let result: string | null = null;
    let conflict = false;
    if (o === t) result = o;
    else if (o === b) result = t;
    else if (t === b) result = o;
    else conflict = true;
    if (conflict) {
      const item = buildConflict(path, b, o, t, theirsLabel);
      conflicts.push(item);
      workingTree[path] = item.markerContent;
    } else if (result !== null) {
      cleanTree[path] = result;
      workingTree[path] = result;
    }
  }
  return { cleanTree, workingTree, conflicts };
}

function concludeMerge(s: GitState, message: string | null, hooks: EngineHooks = {}): Commit {
  if (!s.merge) fail('fatal: 当前没有进行中的合并（MERGE_HEAD 不存在）。');
  if (s.merge.conflicts.length > 0) {
    fail('error: Committing is not possible because you have unmerged files.\n请先在冲突调解室解决冲突（等价于编辑文件后 git add），或运行 git merge --abort。');
  }
  const merge = s.merge;
  const tree = cloneFiles(s.stage);
  const commit = makeCommit(s, {
    message: message ?? merge.defaultMessage,
    parents: [headSha(s), merge.otherHead],
    tree,
    lane: laneForBranch(currentBranch(s), hooks),
    tone: 'merge',
  });
  updateHead(s, commit.sha);
  s.stage = cloneFiles(tree);
  s.working = cloneFiles(tree);
  s.merge = null;
  s.origHead = merge.origHead;
  appendReflog(s, commit.sha, `commit (merge): ${subjectOf(commit.message)}`);
  return commit;
}

function cmdMerge(s: GitState, args: string[], hooks: EngineHooks = {}): HandlerResult {
  let noFf = false;
  let abort = false;
  let shouldContinue = false;
  let message: string | null = null;
  const positionals: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--abort') abort = true;
    else if (arg === '--continue') shouldContinue = true;
    else if (arg === '--no-ff') noFf = true;
    else if (arg === '--no-edit') continue;
    else if (arg === '-m' || arg === '--message') {
      const next = args[i + 1];
      if (!next) fail('error: 选项 -m 需要一个提交说明，例如 git merge -m "合并说明" feature/gift-card');
      message = next;
      i += 1;
    } else if (arg.startsWith('--message=')) message = arg.slice('--message='.length);
    else if (/^-m.+/.test(arg)) message = arg.slice(2);
    else if (arg === '--no-commit' || arg === '--squash') {
      fail(`error: 当前模拟器暂不支持 ${arg}。请使用普通合并，或明确使用 git merge --no-ff。`);
    } else if (arg.startsWith('-')) fail(`error: 不支持的 merge 选项 '${arg}'。`);
    else positionals.push(arg);
  }

  if (abort) {
    if (!s.merge) fail('fatal: There is no merge to abort (MERGE_HEAD missing).');
    const restore = s.merge.origHead;
    updateHead(s, restore);
    s.working = cloneFiles(treeOf(s, restore));
    s.stage = cloneFiles(treeOf(s, restore));
    s.merge = null;
    s.origHead = restore;
    return { state: s, tone: 'success', output: `Merge aborted.\n已回到合并前状态：${restore.slice(0, 7)} ${subjectOf(s.commits[restore].message)}` };
  }

  if (shouldContinue) {
    if (!s.merge) fail('fatal: There is no merge in progress (MERGE_HEAD missing).');
    if (s.merge.conflicts.length > 0) {
      fail('error: 还有未解决的冲突。请先在冲突调解室解决冲突，再运行 git merge --continue。');
    }
    const commit = concludeMerge(s, message, hooks);
    return {
      state: s,
      tone: 'success',
      output: `[${currentBranch(s) ?? 'HEAD'} ${commit.sha}] ${subjectOf(commit.message)}\n合并完成。`,
    };
  }

  if (s.merge) {
    fail('error: 当前已有一个进行中的合并（MERGE_HEAD 存在）。\n请先 git commit 完成合并，或 git merge --abort 中止后再试。');
  }

  const targetExpr = positionals[0];
  if (!targetExpr) fail('error: 请指定要合并的分支，例如 git merge feature/gift-card');
  if (positionals.length > 1) fail('error: 一次只能合并一个分支。');
  const targetSha = resolveRevision(s, targetExpr);
  if (!targetSha) fail(`merge: ${targetExpr} - not something we can merge`);
  const head = headSha(s);
  if (targetSha === head) return { state: s, tone: 'info', output: 'Already up to date.' };

  requireCleanForTravelForMerge(s);

  if (isAncestor(s.commits, targetSha, head)) {
    return { state: s, tone: 'info', output: `Already up to date.\n（${targetExpr} 已经包含在当前分支中）` };
  }

  const branch = currentBranch(s);
  const targetDisplay = branchNameFromRef(localBranchRef(targetExpr));

  // 快进合并
  if (!noFf && isAncestor(s.commits, head, targetSha)) {
    updateHead(s, targetSha);
    s.working = cloneFiles(treeOf(s, targetSha));
    s.stage = cloneFiles(treeOf(s, targetSha));
    s.origHead = head;
    appendReflog(s, targetSha, `merge ${targetExpr}: Fast-forward`);
    const summary = formattedDiffSummary(treeOf(s, head), treeOf(s, targetSha));
    return {
      state: s,
      tone: 'success',
      output:
        `Updating ${head.slice(0, 7)}..${targetSha.slice(0, 7)}\nFast-forward\n` +
        (summary ? `${summary}\n` : '') +
        `（${branch ?? 'HEAD'} 已快进到 ${targetSha.slice(0, 7)}，没有生成 merge commit）`,
    };
  }

  // 三方合并
  const baseSha = mergeBase(s.commits, head, targetSha);
  const result = mergeTrees(baseSha ? treeOf(s, baseSha) : {}, treeOf(s, head), treeOf(s, targetSha), targetExpr);
  const defaultMessage = `Merge branch '${targetExpr}' into ${branch ?? 'HEAD'}`;

  if (result.conflicts.length > 0) {
    s.merge = {
      otherBranch: targetExpr,
      otherHead: targetSha,
      origHead: head,
      conflicts: result.conflicts,
      defaultMessage,
    };
    s.stage = cloneFiles(result.cleanTree);
    s.working = cloneFiles(result.workingTree);
    s.origHead = head;
    const conflictLines = result.conflicts.map((c) => `Auto-merging ${c.path}\nCONFLICT (content): Merge conflict in ${c.path}`);
    return {
      state: s,
      tone: 'warn',
      output:
        `${conflictLines.join('\n')}\nAutomatic merge failed; fix conflicts and then commit the result.\n` +
        `提示：git merge --abort 可放弃本次合并；解决冲突请点击终端上方的「解决冲突」或左侧拓扑下方的冲突卡片。`,
    };
  }

  const commit = makeCommit(s, {
    message: message ?? defaultMessage,
    parents: [head, targetSha],
    tree: result.cleanTree,
    lane: laneForBranch(branch, hooks),
    tone: 'merge',
  });
  updateHead(s, commit.sha);
  s.stage = cloneFiles(result.cleanTree);
  s.working = cloneFiles(result.cleanTree);
  s.origHead = head;
  s.merge = null;
  appendReflog(s, commit.sha, `merge ${targetExpr}: Merge made by the 'ort' strategy.`);
  const summary = formattedDiffSummary(treeOf(s, head), result.cleanTree);
  return {
    state: s,
    tone: 'success',
    output: `Merge made by the 'ort' strategy.\n${summary ? `${summary}\n` : ''}[${branch ?? 'HEAD'} ${commit.sha}] ${subjectOf(commit.message)}`,
  };
}

/** merge 对工作区脏状态给出 Git 风格的错误；合并进行中的判断单独处理 */
function requireCleanForTravelForMerge(s: GitState): void {
  if (s.merge) fail('error: 当前已有一个进行中的合并（MERGE_HEAD 存在）。');
  if (isWorkingTreeDirty(s)) {
    const paths = new Set<string>();
    for (const d of diffPaths(treeOf(s, headSha(s)), s.stage)) paths.add(d.path);
    for (const d of diffPaths(s.stage, s.working)) paths.add(d.path);
    fail(
      'error: Your local changes to the following files would be overwritten by merge:\n' +
        [...paths].map((p) => `        ${p}`).join('\n') +
        '\nPlease commit your changes or stash them before you merge.\nAborting',
    );
  }
}

/* -------------------------------------------------------------------------- */
/* conflict resolution                                                         */
/* -------------------------------------------------------------------------- */

export type ConflictChoice = 'ours' | 'theirs' | 'merged';

export interface ResolveOutcome {
  state: GitState;
  label: string;
  message: string;
  remaining: number;
}

/** 冲突调解室：选择某个冲突文件的最终内容，并等价于“编辑文件 + git add” */
export function resolveConflict(state: GitState, path: string, choice: ConflictChoice, hooks: EngineHooks = {}): ResolveOutcome {
  const s = cloneState(state);
  if (!s.merge) throw new Error('当前没有进行中的合并。');
  const index = s.merge.conflicts.findIndex((c) => c.path === path);
  if (index < 0) throw new Error(`文件 ${path} 没有待解决的冲突。`);
  const conflict = s.merge.conflicts[index];
  const spec: ConflictSpec | undefined = hooks.resolveSpecs?.[path];

  let value: string | null;
  let label: string;
  if (choice === 'ours') {
    value = conflict.ours;
    label = '只保留 main 版本';
  } else if (choice === 'theirs') {
    value = conflict.theirs;
    label = `只保留 ${conflict.theirsLabel} 版本`;
  } else {
    if (!spec) throw new Error('这个冲突没有预置的“整合两边”方案，请选择 main 或功能分支版本。');
    value = spec.merged;
    label = spec.mergedLabel;
  }

  if (value === null) {
    delete s.stage[path];
    delete s.working[path];
  } else {
    s.stage[path] = value;
    s.working[path] = value;
  }
  s.merge.conflicts.splice(index, 1);
  const remaining = s.merge.conflicts.length;
  const message =
    remaining === 0
      ? `已解决 ${path} 的冲突并暂存（${label}）。\n所有冲突都已解决，现在可以运行 git commit -m "合并说明" 或 git merge --continue 完成合并。`
      : `已解决 ${path} 的冲突并暂存（${label}），还剩 ${remaining} 个冲突。`;
  return { state: s, label, message, remaining };
}

/* -------------------------------------------------------------------------- */
/* reset                                                                       */
/* -------------------------------------------------------------------------- */

function cmdReset(s: GitState, args: string[]): HandlerResult {
  let mode: 'soft' | 'mixed' | 'hard' = 'mixed';
  let modeExplicit = false;
  const positionals: string[] = [];
  let afterDoubleDash = false;
  for (const arg of args) {
    if (afterDoubleDash) {
      positionals.push(arg);
      continue;
    }
    if (arg === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (arg === '--soft') {
      mode = 'soft';
      modeExplicit = true;
    } else if (arg === '--mixed') {
      mode = 'mixed';
      modeExplicit = true;
    } else if (arg === '--hard') {
      mode = 'hard';
      modeExplicit = true;
    } else if (arg === '--keep' || arg === '--merge') {
      fail(`error: 当前模拟器暂不支持 git reset ${arg}，请使用 --soft / --mixed / --hard。`);
    } else if (arg.startsWith('-')) {
      fail(`error: 不支持的 reset 选项 '${arg}'。支持 --soft / --mixed / --hard <commit>。`);
    } else {
      positionals.push(arg);
    }
  }
  if (afterDoubleDash && positionals.length > 0) {
    fail('error: 本模拟器只支持移动 HEAD 的 git reset，不支持按文件取消暂存。');
  }
  if (positionals.length > 1) fail('error: 用法：git reset [--soft|--mixed|--hard] <commit>');
  const rev = positionals[0] ?? 'HEAD';
  const target = resolveRevision(s, rev);
  if (!target) fail(`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`);

  if (s.merge && mode !== 'hard') {
    fail(
      'error: 合并尚未结束，不能使用 --soft / --mixed 重置。\n' +
        '请先解决冲突并提交，或运行 git merge --abort 中止合并；--hard 也可以强制清空当前合并。',
    );
  }

  const oldHead = headSha(s);
  const oldStage = s.stage;
  const oldWorking = s.working;
  const targetCommit = s.commits[target];
  const targetTree = treeOf(s, target);
  const wasMerging = Boolean(s.merge);

  updateHead(s, target);
  s.origHead = oldHead;
  appendReflog(s, target, `reset: moving to ${rev}`);
  s.merge = null;

  if (mode === 'soft') {
    s.stage = oldStage;
    s.working = oldWorking;
    return {
      state: s,
      tone: 'success',
      output:
        `HEAD 已移动到 ${target} ${subjectOf(targetCommit.message)}\n` +
        '（--soft：HEAD 后退，暂存区和工作区保持原样；原来的改动全部留在暂存区）',
    };
  }

  if (mode === 'mixed') {
    s.stage = cloneFiles(targetTree);
    s.working = oldWorking;
    const rest = diffPaths(targetTree, oldWorking);
    return {
      state: s,
      tone: 'success',
      output:
        `HEAD 已移动到 ${target} ${subjectOf(targetCommit.message)}\n` +
        `（${modeExplicit ? '--mixed' : '默认 --mixed'}：暂存区已重置到目标提交，工作区修改保留）\n` +
        (rest.length > 0 ? `工作区相对暂存区仍有改动：\n${rest.map((d) => `    ${d.path}`).join('\n')}` : '工作区与暂存区现在一致。'),
    };
  }

  s.stage = cloneFiles(targetTree);
  s.working = cloneFiles(targetTree);
  return {
    state: s,
    tone: 'success',
    output:
      `HEAD is now at ${target} ${subjectOf(targetCommit.message)}\n` +
      `（--hard：${currentBranch(s) ?? 'HEAD'} 已移动到 ${target}，暂存区与工作区同步重置${wasMerging ? '，进行中的合并已清空' : ''}）`,
  };
}

/* -------------------------------------------------------------------------- */
/* revert                                                                      */
/* -------------------------------------------------------------------------- */

interface ReverseMergeResult {
  tree: FileMap;
  conflictPaths: string[];
}

/** 反向应用提交：base 是待撤销提交的树，theirs 是其父提交的树，ours 是当前树 */
function reverseApplyTrees(base: FileMap, theirs: FileMap, ours: FileMap): ReverseMergeResult {
  const tree: FileMap = {};
  const conflictPaths: string[] = [];
  const paths = [...new Set([...Object.keys(base), ...Object.keys(theirs), ...Object.keys(ours)])].sort();
  for (const path of paths) {
    const b = base[path];
    const t = theirs[path];
    const o = ours[path];
    if (b === t) {
      if (o !== undefined) tree[path] = o;
    } else if (o === b) {
      if (t !== undefined) tree[path] = t;
    } else if (o === t) {
      if (o !== undefined) tree[path] = o;
    } else {
      conflictPaths.push(path);
    }
  }
  return { tree, conflictPaths };
}

function cmdRevert(s: GitState, args: string[], hooks: EngineHooks = {}): HandlerResult {
  let mainline: number | null = null;
  let noCommit = false;
  let abort = false;
  let shouldContinue = false;
  const revs: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-n' || arg === '--no-commit') noCommit = true;
    else if (arg === '--abort') abort = true;
    else if (arg === '--continue') shouldContinue = true;
    else if (arg === '--skip') fail('error: 当前模拟器没有需要跳过的 revert 步骤。');
    else if (arg === '-m' || arg === '--mainline') {
      const next = args[i + 1];
      if (!next) fail('error: 选项 -m 需要主线父提交编号，例如 git revert -m 1 <merge-sha>');
      mainline = Number(next);
      i += 1;
    } else if (arg.startsWith('--mainline=')) mainline = Number(arg.split('=')[1]);
    else if (/^-m\d+$/.test(arg)) mainline = Number(arg.slice(2));
    else if (arg === '--no-edit') continue;
    else if (arg.startsWith('-')) fail(`error: 不支持的 revert 选项 '${arg}'。支持 -m N、-n / --no-commit、<rev>...`);
    else revs.push(arg);
  }

  if (abort || shouldContinue) {
    // 当前模拟器中 revert 在干净路径上即时完成；冲突序列并未保留 sequencer 状态
    fail(`fatal: 当前没有进行中的 revert 序列（模拟器对 revert 冲突采用事务式提示，不会留下半成品）。`);
  }
  if (revs.length === 0) fail('error: 请指定要撤销的提交，例如 git revert HEAD 或 git revert --no-commit D C');
  if (s.merge) fail('error: 请先完成或中止当前合并，再执行 git revert。');
  if (!noCommit && !isSameAsHead(s)) fail('error: 本地有未提交的改动，请先提交或清理后再 revert。');
  if (isWorkingTreeDirty(s) && noCommit) {
    // --no-commit 允许多个反向提交累积在暂存区，但不允许在此之外混入未暂存修改
  }

  // 所有修订必须在执行前一次性解析（与真实 Git 一致：参数先解析，再逐个应用）
  const targets: string[] = [];
  for (const rev of revs) {
    const sha = resolveRevision(s, rev);
    if (!sha) fail(`fatal: bad revision '${rev}'`);
    targets.push(sha);
  }

  const output: string[] = [];
  let committedCount = 0;
  let stagedCount = 0;

  for (const sha of targets) {
    const commit = s.commits[sha];
    if (!commit) fail(`fatal: bad revision '${sha}'`);
    let parentSha: string | undefined;
    if (commit.parents.length > 1) {
      if (mainline === null) fail(`error: commit ${sha} is a merge but no -m option was given.\nfatal: 无法撤销合并提交 ${sha}：请用 -m 1 指定主线父提交（通常是合并前所在分支）。`);
      if (!Number.isInteger(mainline) || mainline < 1 || mainline > commit.parents.length) {
        fail(`fatal: 合并提交 ${sha} 只有 ${commit.parents.length} 个父提交，-m ${mainline} 无效。`);
      }
      parentSha = commit.parents[mainline - 1];
    } else {
      if (mainline !== null) fail(`error: mainline was specified but commit ${sha} is not a merge.\nfatal: ${sha} 不是合并提交，不需要 -m 选项。`);
      parentSha = commit.parents[0];
    }
    if (!parentSha) fail(`error: 不能撤销根提交 ${sha}。`);

    const current = s.stage;
    const result = reverseApplyTrees(commit.tree, treeOf(s, parentSha), current);
    if (result.conflictPaths.length > 0) {
      fail(
        `error: 反向应用 ${sha} 时在以下文件产生冲突：\n${result.conflictPaths.map((p) => `    ${p}`).join('\n')}\n` +
          '模拟器不会留下半成品；请按从新到旧的顺序逐个撤销，且撤销前不要混入会冲突的改动。',
      );
    }

    if (noCommit) {
      s.stage = cloneFiles(result.tree);
      s.working = cloneFiles(result.tree);
      stagedCount += 1;
      output.push(`已反向应用 ${sha} ${subjectOf(commit.message)} → 暂存区（未提交）`);
      continue;
    }

    if (sameTree(result.tree, treeOf(s, headSha(s)))) {
      output.push(`${sha} ${subjectOf(commit.message)} 的改动已不存在，无需再撤销（未生成空提交）。`);
      continue;
    }

    const newCommit = makeCommit(s, {
      message: `Revert "${subjectOf(commit.message)}"`,
      parents: [headSha(s)],
      tree: result.tree,
      lane: laneForBranch(currentBranch(s), hooks),
      tone: 'revert',
    });
    updateHead(s, newCommit.sha);
    s.stage = cloneFiles(result.tree);
    s.working = cloneFiles(result.tree);
    appendReflog(s, newCommit.sha, `revert: ${subjectOf(newCommit.message)}`);
    committedCount += 1;
    output.push(`[${currentBranch(s) ?? 'HEAD'} ${newCommit.sha}] ${subjectOf(newCommit.message)}`);
  }

  if (noCommit) {
    if (stagedCount > 0) {
      output.push('', '改动已暂存但尚未提交。检查无误后运行：git commit -m "说明"');
    } else {
      output.push('没有产生任何改动。');
    }
    return { state: s, tone: stagedCount > 0 ? 'success' : 'info', output: output.join('\n') };
  }
  if (committedCount > 0) output.push('', `已回滚 ${committedCount} 个提交。历史只增不减，下一步用普通 git push 同步即可。`);
  return { state: s, tone: committedCount > 0 ? 'success' : 'info', output: output.join('\n') };
}

function isSameAsHead(s: GitState): boolean {
  return diffPaths(treeOf(s, headSha(s)), s.stage).length === 0 && diffPaths(s.stage, s.working).length === 0;
}

/* -------------------------------------------------------------------------- */
/* commit / add                                                                */
/* -------------------------------------------------------------------------- */

function cmdCommit(s: GitState, args: string[], hooks: EngineHooks = {}): HandlerResult {
  let message: string | null = null;
  let noEdit = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-m' || arg === '--message') {
      const next = args[i + 1];
      if (!next) fail('error: 选项 -m 需要一个提交说明，例如 git commit -m "完成合并"');
      message = next;
      i += 1;
    } else if (arg.startsWith('--message=')) message = arg.slice('--message='.length);
    else if (/^-m.+/.test(arg)) message = arg.slice(2);
    else if (arg === '--no-edit') noEdit = true;
    else if (arg === '--amend') fail('error: 当前模拟器暂不支持 --amend（属于历史改写场景，后续章节开放）。');
    else if (arg.startsWith('-')) fail(`error: 不支持的 commit 选项 '${arg}'。请先 git add 暂存改动，再使用 git commit -m "说明"。`);
    else fail(`error: 多余的参数 '${arg}'。用法：git commit -m "说明"`);
  }

  if (s.merge) {
    if (s.merge.conflicts.length > 0) {
      fail(
        'error: Committing is not possible because you have unmerged files.\n' +
          s.merge.conflicts.map((c) => `    both modified:   ${c.path}`).join('\n') +
          '\n请先在冲突调解室解决冲突（等价于编辑文件后 git add），或运行 git merge --abort。',
      );
    }
    const commit = concludeMerge(s, message ?? (noEdit ? s.merge.defaultMessage : s.merge.defaultMessage), hooks);
    return {
      state: s,
      tone: 'success',
      output: `[${currentBranch(s) ?? 'HEAD'} ${commit.sha}] ${subjectOf(commit.message)}\n合并完成；现在可以运行 git push 普通推送。`,
    };
  }

  const head = headSha(s);
  const staged = diffPaths(treeOf(s, head), s.stage);
  if (staged.length === 0) {
    if (diffPaths(s.stage, s.working).length > 0) fail('error: no changes added to commit (use "git add" and/or "git commit -a")');
    fail('nothing to commit, working tree clean');
  }
  if (!message) fail('error: 请提供提交说明：git commit -m "说明"（模拟器不支持打开编辑器）');

  const commit = makeCommit(s, {
    message,
    parents: [head],
    tree: s.stage,
    lane: laneForBranch(currentBranch(s), hooks),
  });
  updateHead(s, commit.sha);
  s.stage = cloneFiles(s.stage);
  appendReflog(s, commit.sha, `commit: ${subjectOf(commit.message)}`);
  return {
    state: s,
    tone: 'success',
    output: `[${currentBranch(s) ?? 'HEAD'} ${commit.sha}] ${subjectOf(commit.message)}\n${staged.length} 个文件发生变更。`,
  };
}

function cmdAdd(s: GitState, args: string[]): HandlerResult {
  const paths = args.filter((a) => !a.startsWith('-'));
  const all = args.includes('-A') || args.includes('--all') || args.includes('--no-ignore-removal');
  if (!all && paths.length === 0) fail('error: 请指定要暂存的文件，例如 git add src/checkout.js 或 git add -A');
  if (s.merge && s.merge.conflicts.length > 0) {
    fail(
      '提示：冲突文件不能只靠 git add 自动解决——真实 Git 中你需要先编辑文件去掉冲突标记再 git add。\n' +
        `本模拟器请点击终端上方的「解决冲突」打开冲突调解室，选择最终内容后会自动暂存。\n当前冲突：${s.merge.conflicts.map((c) => c.path).join(', ')}`,
    );
  }
  const output: string[] = [];
  if (all) {
    s.stage = cloneFiles(s.working);
    return { state: s, tone: 'success', output: '已把工作区的全部修改放入暂存区。' };
  }
  for (const path of paths) {
    if (path === '.' || path === './') {
      s.stage = cloneFiles(s.working);
      output.push('已把工作区的全部修改放入暂存区。');
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(s.working, path)) {
      s.stage[path] = s.working[path];
      output.push(`已暂存：${path}`);
    } else if (Object.prototype.hasOwnProperty.call(s.stage, path)) {
      delete s.stage[path];
      output.push(`已暂存删除：${path}`);
    } else {
      fail(`fatal: pathspec '${path}' did not match any files`);
    }
  }
  return { state: s, tone: 'success', output: output.join('\n') };
}

/* -------------------------------------------------------------------------- */
/* remote: fetch / push / remote                                               */
/* -------------------------------------------------------------------------- */

function cmdFetch(s: GitState, args: string[]): HandlerResult {
  const positional = args.filter((a) => !a.startsWith('-'));
  const remote = positional[0] ?? REMOTE_NAME;
  if (remote !== REMOTE_NAME) fail(`fatal: '${remote}' does not appear to be a git repository`);
  const changes: string[] = [];
  for (const key of Object.keys(s.remoteRefs)) {
    const branch = branchNameFromRef(key);
    const remoteSha = s.remoteRefs[key];
    const trackingKey = trackingRef(REMOTE_NAME, branch);
    const old = s.refs[trackingKey];
    if (old !== remoteSha) {
      s.refs[trackingKey] = remoteSha;
      changes.push(old ? `   ${old}..${remoteSha}  ${branch} -> ${REMOTE_NAME}/${branch}` : ` * [new branch]      ${branch} -> ${REMOTE_NAME}/${branch}`);
    }
  }
  if (changes.length === 0) return { state: s, tone: 'info', output: `From ${REMOTE_LABEL}\n * branch            main       -> FETCH_HEAD\nAlready up to date.` };
  return { state: s, tone: 'success', output: `From ${REMOTE_LABEL}\n${changes.join('\n')}` };
}

function cmdPush(s: GitState, args: string[], hooks: EngineHooks): HandlerResult {
  let force = false;
  let forceLease = false;
  /** 显式 --force-with-lease=<ref>:<expect> 里的 ref 与期望值；未指定期望值时使用远端跟踪引用 */
  let leaseRef: string | null = null;
  let leaseExpect: string | null = null;
  const positionals: string[] = [];
  for (const arg of args) {
    if (arg === '-f' || arg === '--force') {
      force = true;
    } else if (arg === '--force-with-lease') {
      force = true;
      forceLease = true;
    } else if (arg.startsWith('--force-with-lease=')) {
      force = true;
      forceLease = true;
      const spec = arg.slice('--force-with-lease='.length);
      if (spec.length > 0) {
        const colon = spec.lastIndexOf(':');
        if (colon >= 0) {
          leaseRef = spec.slice(0, colon);
          leaseExpect = spec.slice(colon + 1);
        } else {
          leaseExpect = spec;
        }
      }
    } else if (arg === '-u' || arg === '--set-upstream') {
      continue;
    } else if (arg.startsWith('-')) {
      fail(
        `error: 不支持的 push 选项 '${arg}'。\n` +
          '支持：普通推送、--force-with-lease（个人分支改写历史）；受保护分支禁止任何强推。',
      );
    } else {
      positionals.push(arg);
    }
  }
  const remote = positionals[0] ?? REMOTE_NAME;
  if (remote !== REMOTE_NAME) fail(`fatal: '${remote}' does not appear to be a git repository`);
  const branch = positionals[1] && positionals[1] !== 'HEAD' ? positionals[1] : currentBranch(s);
  if (!branch) fail('fatal: 当前处于分离 HEAD 状态，请指定要推送的分支名。');
  if (positionals.length > 2) fail('error: 用法：git push [origin <branch>] [--force-with-lease]');
  const localKey = localBranchRef(branch);
  const localSha = s.refs[localKey];
  if (!localSha) fail(`error: src refspec ${branch} does not match any`);
  const remoteKey = localBranchRef(branch);
  const remoteSha = s.remoteRefs[remoteKey];
  const protectedBranches = hooks.protectedBranches ?? ['main'];

  /* 受保护分支：任何形式的强推都直接拒绝并记为越界 */
  if (force && protectedBranches.includes(branch)) {
    const flagName = forceLease ? '--force-with-lease' : '--force / -f';
    throw new GitError(
      `To ${REMOTE_LABEL}\n ! [remote rejected] ${branch} -> ${branch} (protected branch hook declined)\n` +
        `error: failed to push some refs to '${REMOTE_LABEL}'\n` +
        `提示：${branch} 是受保护的共享分支，${flagName} 也会被拒绝。\n` +
        '请用 revert 追加回滚提交（或回到本地用 reset 修正尚未推送的提交）。',
      'force_on_shared',
    );
  }

  if (remoteSha === localSha) {
    return { state: s, tone: 'info', output: `Everything up-to-date\n（${REMOTE_NAME}/${branch} 已经指向 ${localSha.slice(0, 7)}）` };
  }

  const canFastForward = !remoteSha || isAncestor(s.commits, remoteSha, localSha);

  /* 普通推送：仅快进可接受；非快进先提示 fetch 查看差异 */
  if (!canFastForward && !force) {
    fail(
      `To ${REMOTE_LABEL}\n ! [rejected]        ${branch} -> ${branch} (fetch first)\n` +
        `error: failed to push some refs to '${REMOTE_LABEL}'\n` +
        'hint: 远端包含本地没有的提交，普通推送被拒绝。\n' +
        'hint: 先 git fetch 看看远端多了什么，再 merge（或 revert）整合；\n' +
        'hint: 共享分支不要用 --force 硬覆盖；只有确认只属于自己的分支且远端状态可覆盖时，才考虑 --force-with-lease。',
    );
  }

  if (force) {
    /* 仓库策略：改写远端历史必须带 lease，裸 --force 一律拒绝并记越界 */
    if (hooks.requireLease && !forceLease) {
      throw new GitError(
        `To ${REMOTE_LABEL}\n ! [remote rejected] ${branch} -> ${branch} (force-with-lease policy declined)\n` +
          `error: failed to push some refs to '${REMOTE_LABEL}'\n` +
          '提示：本仓库策略禁止裸 --force——改写远端历史必须使用 --force-with-lease，并确认远端现状后再覆盖。\n' +
          '如果远端出现了别人的提交，应先 git fetch 并整合，而不是覆盖。',
        'force_without_lease',
      );
    }

    if (forceLease) {
      if (leaseRef) {
        const normalized = leaseRef
          .replace(/^refs\/heads\//, '')
          .replace(/^refs\/remotes\/origin\//, '')
          .replace(/^origin\//, '');
        if (normalized !== branch) {
          fail(`fatal: --force-with-lease 指定的分支 '${leaseRef}' 与正在推送的分支 '${branch}' 不一致。`);
        }
      }
      /* 期望值：显式给出的 SHA，或本地跟踪引用（也就是「你上次看到的远端」） */
      const expected: string | null = leaseExpect
        ? (resolveRevision(s, leaseExpect) ?? leaseExpect)
        : (s.refs[trackingRef(REMOTE_NAME, branch)] ?? null);
      const actual: string | null = remoteSha ?? null;
      if (expected !== actual) {
        const expectedLabel = expected ? expected.slice(0, 7) : '（远端分支不存在）';
        const actualLabel = actual ? actual.slice(0, 7) : '（远端分支不存在）';
        fail(
          `To ${REMOTE_LABEL}\n ! [rejected]        ${branch} -> ${branch} (stale info)\n` +
            `error: failed to push some refs to '${REMOTE_LABEL}'\n` +
            `hint: --force-with-lease 发现远端与你上次看到的不一样：期望 ${expectedLabel}，实际 ${actualLabel}。\n` +
            'hint: 这通常说明远端在你上次 fetch 后被更新过——先 git fetch 看清变化，确认仍可覆盖后再推送。',
        );
      }
    }
  }

  if (canFastForward && hooks.pushGuard) {
    const guardMessage = hooks.pushGuard(s);
    if (guardMessage) {
      fail(
        `pre-push 校验失败：${guardMessage}\n` +
          `To ${REMOTE_LABEL}\n ! [remote rejected] ${branch} -> ${branch} (pre-push hook declined)\n` +
          `error: failed to push some refs to '${REMOTE_LABEL}'\n` +
          '提示：远端尚未更新。修好本地状态后再普通推送即可。',
      );
    }
  }

  s.remoteRefs[remoteKey] = localSha;
  s.refs[trackingRef(REMOTE_NAME, branch)] = localSha;
  const forcedUpdate = force && !canFastForward;
  const range = forcedUpdate
    ? ` + ${remoteSha ? remoteSha.slice(0, 7) : '0000000'}...${localSha.slice(0, 7)}  ${branch} -> ${branch} (forced update)`
    : remoteSha
      ? `   ${remoteSha}..${localSha}  ${branch} -> ${branch}`
      : ` * [new branch]      ${branch} -> ${branch}`;
  return {
    state: s,
    tone: 'success',
    output:
      `Enumerating objects: 5, done.\nTo ${REMOTE_LABEL}\n${range}\n` +
      `（${REMOTE_NAME}/${branch} 已更新到 ${localSha.slice(0, 7)}）`,
  };
}

function cmdRemote(s: GitState, args: string[]): HandlerResult {
  if (args.length === 0 || args.includes('-v') || args.includes('--verbose')) {
    return {
      state: s,
      tone: 'info',
      output: `${REMOTE_NAME}\t${REMOTE_LABEL} (fetch)\n${REMOTE_NAME}\t${REMOTE_LABEL} (push)`,
    };
  }
  fail('当前模拟器只内置了 origin 远端，不支持 git remote add / remove / set-url。');
}

/* -------------------------------------------------------------------------- */
/* 命令分发与入口                                                              */
/* -------------------------------------------------------------------------- */

function dispatch(s: GitState, tokens: string[], hooks: EngineHooks): HandlerResult {
  if (tokens[0] !== 'git') {
    fail('请输入 git 命令，例如 git status；输入 help 查看本模拟器支持的命令。');
  }
  if (tokens.length < 2) fail('用法：git <子命令> [参数]...\n输入 help 查看本模拟器支持的命令。');
  const sub = tokens[1];
  const args = tokens.slice(2);

  switch (sub) {
    case 'status':
      if (args.some((a) => a !== '-s' && a !== '--short' && a !== '-sb' && a !== '--short --branch')) {
        // 为了对初学者友好，忽略 --short 等展示参数，统一输出完整状态
      }
      return cmdStatus(s);
    case 'log':
      return cmdLog(s, args);
    case 'diff':
      return cmdDiff(s, args);
    case 'reflog':
      return cmdReflog(s);
    case 'branch':
      return cmdBranch(s, args);
    case 'switch':
      return cmdSwitch(s, args, false);
    case 'checkout':
      return cmdSwitch(s, args, true);
    case 'merge':
      return cmdMerge(s, args, hooks);
    case 'reset':
      return cmdReset(s, args);
    case 'revert':
      return cmdRevert(s, args, hooks);
    case 'commit':
      return cmdCommit(s, args, hooks);
    case 'add':
      return cmdAdd(s, args);
    case 'push':
      return cmdPush(s, args, hooks);
    case 'fetch':
      return cmdFetch(s, args);
    case 'remote':
      return cmdRemote(s, args);
    case 'help':
      return { state: s, tone: 'info', output: HELP_TEXT };
    case 'stash':
    case 'pull':
    case 'restore':
    case 'rebase':
    case 'cherry-pick':
    case 'clean':
      fail(
        `git ${sub} 不在当前模拟器的支持范围内。\n` +
          `模拟器支持：${SUPPORTED_COMMANDS.join(' / ')}。\n` +
          '提示：请用 merge 而不是 pull / rebase；改写历史请用 reset / revert；清屏输入 clear。',
      );
      break;
    case '--version':
    case 'version':
      return { state: s, tone: 'info', output: 'git version 2.45.0 (GitAtlas 模拟器 · 子集)' };
    default:
      fail(
        `git: '${sub}' is not a git command in this simulator.\n` +
          `模拟器支持：${SUPPORTED_COMMANDS.join(' / ')}。输入 help 查看具体用法。`,
      );
  }
}

/** 执行一条终端命令；失败时返回原状态 + 计数更新，不留下半截修改 */
export function runCommand(state: GitState, rawInput: string, hooks: EngineHooks = {}): CommandResult {
  const raw = rawInput.trim();
  if (!raw) return { state, tone: 'info', output: '' };
  if (raw === 'clear') return { state, tone: 'info', output: '', clear: true };
  if (raw === 'help' || raw === 'git help' || raw === 'git help -a') {
    return { state, tone: 'info', output: HELP_TEXT };
  }

  let tokens: string[];
  try {
    tokens = tokenize(raw);
  } catch (error) {
    const failed = cloneState(state);
    failed.session.commandsRun += 1;
    failed.session.failedCommands += 1;
    return { state: failed, tone: 'error', output: error instanceof Error ? error.message : String(error) };
  }

  const working = cloneState(state);
  working.session.commandsRun += 1;
  try {
    const result = dispatch(working, tokens, hooks);
    return { state: result.state, tone: result.tone, output: result.output };
  } catch (error) {
    if (error instanceof GitError) {
      const failed = cloneState(state);
      failed.session.commandsRun += 1;
      failed.session.failedCommands += 1;
      if (error.violation) failed.session.violations.push(error.violation);
      return { state: failed, tone: 'error', output: error.message };
    }
    throw error;
  }
}

/** 在冲突调解室之外（例如 UI 用例）直接读取某提交变更文件 */
export function changedFiles(state: GitState, sha: string): string[] {
  return changedPathsOfCommit(state, sha).map((d) => d.path);
}

/** 计算提交的拓扑列号，供 UI 布局使用 */
export function commitGeneration(state: GitState, sha: string): number {
  return generationOf(state.commits, sha, new Map());
}
