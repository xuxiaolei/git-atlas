/** 修订解析、提交图遍历与文件树工具 */
import type { Commit, FileMap, GitState } from './model';

export const HEADS_PREFIX = 'refs/heads/';
export const REMOTES_PREFIX = 'refs/remotes/';

export function localBranchRef(name: string): string {
  return `${HEADS_PREFIX}${name}`;
}

export function trackingRef(remote: string, branch: string): string {
  return `${REMOTES_PREFIX}${remote}/${branch}`;
}

export function branchNameFromRef(ref: string): string {
  return ref.startsWith(HEADS_PREFIX) ? ref.slice(HEADS_PREFIX.length) : ref;
}

export function currentBranch(state: GitState): string | null {
  return state.head.type === 'branch' ? branchNameFromRef(state.head.ref) : null;
}

export function headSha(state: GitState): string {
  return state.head.type === 'branch' ? state.refs[state.head.ref] : state.head.sha;
}

export function subjectOf(message: string): string {
  return message.split('\n')[0] ?? '';
}

export function branchHead(state: GitState, name: string): string | undefined {
  return state.refs[localBranchRef(name)];
}

export function remoteHead(state: GitState, remote: string, name: string): string | undefined {
  return state.remoteRefs[localBranchRef(name)] ?? state.refs[trackingRef(remote, name)];
}

/**
 * 解析 Git 修订表达式。
 * 支持：HEAD / ORIG_HEAD / MERGE_HEAD / 分支名 / origin/main / 完整或短 SHA，
 * reflog 写法 HEAD@{n}（以及 @{n}、当前分支@{n}），
 * 以及链式后缀 ^、^n、~、~n（例如 HEAD^1、HEAD~2）。
 */
export function resolveRevision(state: GitState, raw: string): string | null {
  const expr = raw.trim();
  if (!expr) return null;

  let cut = expr.length;
  for (let i = 0; i < expr.length; i += 1) {
    if (expr[i] === '~' || expr[i] === '^') {
      cut = i;
      break;
    }
  }
  const base = expr.slice(0, cut);
  const suffix = expr.slice(cut);
  if (!base) return null;

  let sha: string | undefined;
  const reflogMatch = /^(.*)@\{(\d+)\}$/.exec(base);
  if (reflogMatch) {
    const refName = reflogMatch[1];
    const index = Number(reflogMatch[2]);
    const branch = currentBranch(state);
    const isHeadRef = refName === 'HEAD' || refName === '@' || (branch !== null && refName === branch);
    if (isHeadRef) sha = state.reflog[index]?.sha;
  } else if (base === 'HEAD' || base === '@') {
    sha = headSha(state);
  } else if (base === 'ORIG_HEAD') {
    sha = state.origHead ?? undefined;
  } else if (base === 'MERGE_HEAD') {
    sha = state.merge?.otherHead;
  } else if (base.startsWith('refs/')) {
    sha = state.refs[base];
  } else {
    sha = state.refs[localBranchRef(base)] ?? state.refs[`${REMOTES_PREFIX}${base}`];
    if (!sha && /^[0-9a-fA-F]{4,40}$/.test(base)) {
      const lower = base.toLowerCase();
      const matches = Object.keys(state.commits).filter((item) => item.startsWith(lower));
      if (matches.length === 1) sha = matches[0];
    }
  }
  if (!sha) return null;
  let current: string = sha;

  if (suffix) {
    const re = /([~^])(\d*)/g;
    let consumed = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(suffix)) !== null) {
      if (match.index !== consumed) return null;
      consumed = re.lastIndex;
      const op = match[1];
      const n = match[2] === '' ? 1 : Number(match[2]);
      if (!Number.isInteger(n) || n < 0) return null;
      if (op === '~') {
        for (let i = 0; i < n; i += 1) {
          const parent: string | undefined = state.commits[current]?.parents[0];
          if (!parent) return null;
          current = parent;
        }
      } else {
        if (n === 0) continue;
        const parent: string | undefined = state.commits[current]?.parents[n - 1];
        if (!parent) return null;
        current = parent;
      }
    }
    if (consumed !== suffix.length) return null;
  }

  return state.commits[current] ? current : null;
}

/** ancestor 是否等于 descendant，或位于 descendant 的祖先链上 */
export function isAncestor(commits: Record<string, Commit>, ancestor: string, descendant: string): boolean {
  if (ancestor === descendant) return true;
  const stack = [descendant];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    const commit = commits[current];
    if (!commit) continue;
    for (const parent of commit.parents) {
      if (parent === ancestor) return true;
      stack.push(parent);
    }
  }
  return false;
}

/** 收集从给定起点（含）可达的全部提交 SHA */
export function collectReachable(commits: Record<string, Commit>, tips: Iterable<string>): Set<string> {
  const seen = new Set<string>();
  const stack = [...tips];
  while (stack.length > 0) {
    const sha = stack.pop() as string;
    if (!sha || seen.has(sha) || !commits[sha]) continue;
    seen.add(sha);
    for (const parent of commits[sha].parents) stack.push(parent);
  }
  return seen;
}

/** 两个提交的最近公共祖先（best common ancestor） */
export function mergeBase(
  commits: Record<string, Commit>,
  a: string,
  b: string,
  memo: Map<string, number> = new Map(),
): string | null {
  const ancestorsA = collectReachable(commits, [a]);
  const ancestorsB = collectReachable(commits, [b]);
  const common = [...ancestorsA].filter((sha) => ancestorsB.has(sha));
  if (common.length === 0) return null;
  const best = common.filter((sha) => !common.some((other) => other !== sha && isAncestor(commits, sha, other)));
  if (best.length === 0) return null;
  return best.sort((x, y) => generationOf(commits, y, memo) - generationOf(commits, x, memo))[0];
}

/** 拓扑列号：根提交为 0，其余为 1 + 所有父提交列号的最大值 */
export function generationOf(
  commits: Record<string, Commit>,
  sha: string,
  memo: Map<string, number> = new Map(),
): number {
  const cached = memo.get(sha);
  if (cached !== undefined) return cached;
  const commit = commits[sha];
  if (!commit) return 0;
  memo.set(sha, 0);
  let gen = 0;
  for (const parent of commit.parents) {
    if (commits[parent]) gen = Math.max(gen, generationOf(commits, parent, memo) + 1);
  }
  memo.set(sha, gen);
  return gen;
}

/** 本地可见的引用尖端：本地分支 + 远端跟踪引用（远端仓库里尚未 fetch 的提交不可见） */
export function allRefTips(state: GitState): string[] {
  return [...new Set(Object.values(state.refs))].filter((sha) => Boolean(state.commits[sha]));
}

/** 拓扑图/日志可见提交：从全部本地与远端跟踪引用可达 */
export function visibleCommitShas(state: GitState): string[] {
  return [...collectReachable(state.commits, allRefTips(state))];
}

/** 从 HEAD 出发的父提交链（--first-parent） */
export function firstParentChain(state: GitState): string[] {
  const chain: string[] = [];
  let sha: string | undefined = headSha(state);
  while (sha && state.commits[sha]) {
    chain.push(sha);
    sha = state.commits[sha].parents[0];
  }
  return chain;
}

/** 日志展示排序：最新（列号大）在前；同列时功能分支（lane 1）先于主线；再按插入顺序 */
export function sortCommitsForLog(state: GitState, shas: Iterable<string>): string[] {
  const memo = new Map<string, number>();
  const order = new Map(state.commitOrder.map((sha, index) => [sha, index]));
  return [...shas].sort((a, b) => {
    const genDiff = generationOf(state.commits, b, memo) - generationOf(state.commits, a, memo);
    if (genDiff !== 0) return genDiff;
    const laneDiff = (state.commits[b]?.lane ?? 0) - (state.commits[a]?.lane ?? 0);
    if (laneDiff !== 0) return laneDiff;
    return (order.get(b) ?? -1) - (order.get(a) ?? -1);
  });
}

/** 某提交上的引用装饰，例如 ["HEAD -> main", "origin/main"] */
export function decorationsFor(state: GitState, sha: string): string[] {
  const result: string[] = [];
  const headBranch = currentBranch(state);
  if (state.head.type === 'detached' && state.head.sha === sha) result.push('HEAD');
  if (headBranch && state.refs[localBranchRef(headBranch)] === sha) {
    result.push(`HEAD -> ${headBranch}`);
  }
  const locals = Object.keys(state.refs)
    .filter((key) => key.startsWith(HEADS_PREFIX))
    .map((key) => branchNameFromRef(key))
    .sort();
  for (const name of locals) {
    if (name === headBranch) continue;
    if (state.refs[localBranchRef(name)] === sha) result.push(name);
  }
  const remotes = Object.keys(state.refs)
    .filter((key) => key.startsWith(REMOTES_PREFIX))
    .map((key) => key.slice(REMOTES_PREFIX.length))
    .sort();
  for (const name of remotes) {
    if (state.refs[`${REMOTES_PREFIX}${name}`] === sha) result.push(name);
  }
  return result;
}

export function sameContent(a: string | undefined, b: string | undefined): boolean {
  return a === b;
}

export function sameTree(a: FileMap, b: FileMap): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export interface PathDiff {
  path: string;
  kind: 'added' | 'modified' | 'deleted';
}

/** 比较两棵树：从 from 到 to 发生了哪些变化 */
export function diffPaths(from: FileMap, to: FileMap): PathDiff[] {
  const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort();
  const result: PathDiff[] = [];
  for (const path of paths) {
    const before = from[path];
    const after = to[path];
    if (before === after) continue;
    if (before === undefined) result.push({ path, kind: 'added' });
    else if (after === undefined) result.push({ path, kind: 'deleted' });
    else result.push({ path, kind: 'modified' });
  }
  return result;
}

export function treeOf(state: GitState, sha: string | undefined): FileMap {
  return sha ? (state.commits[sha]?.tree ?? {}) : {};
}

/** 提交相对第一父提交新增/修改/删除了哪些文件 */
export function changedPathsOfCommit(state: GitState, sha: string): PathDiff[] {
  const commit = state.commits[sha];
  if (!commit) return [];
  const parentTree = commit.parents[0] ? treeOf(state, commit.parents[0]) : {};
  return diffPaths(parentTree, commit.tree);
}

export function containsConflictMarkers(tree: FileMap): string[] {
  const marker = /^(<{7} |={7}$|>{7} )/m;
  return Object.keys(tree)
    .filter((path) => marker.test(tree[path] ?? ''))
    .sort();
}

export function isWorkingTreeDirty(state: GitState): boolean {
  if (state.merge) return true;
  const headTree = treeOf(state, headSha(state));
  return !sameTree(state.stage, headTree) || !sameTree(state.working, state.stage);
}

export function aheadBehind(state: GitState, branch: string, remote = 'origin'): { ahead: number; behind: number } | null {
  const local = state.refs[localBranchRef(branch)];
  const remoteSha = state.refs[trackingRef(remote, branch)];
  if (!local || !remoteSha) return null;
  const localSet = collectReachable(state.commits, [local]);
  const remoteSet = collectReachable(state.commits, [remoteSha]);
  let ahead = 0;
  let behind = 0;
  for (const sha of localSet) if (!remoteSet.has(sha)) ahead += 1;
  for (const sha of remoteSet) if (!localSet.has(sha)) behind += 1;
  return { ahead, behind };
}
