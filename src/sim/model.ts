/** GitAtlas 模拟器：核心数据模型 */

export type FileMap = Record<string, string>;

export type CommitTone = 'normal' | 'feature' | 'merge' | 'danger' | 'revert';

export interface Commit {
  /** 7 位短 SHA，在本仓库内唯一 */
  sha: string;
  /** 提交信息（第一行即 subject，可含换行） */
  message: string;
  /** 父提交 SHA，按顺序排列；合并提交有两个父提交 */
  parents: string[];
  /** 该提交的完整文件树快照 */
  tree: FileMap;
  /** 拓扑图的泳道：0 = main 主线，1 = 功能分支线 */
  lane: number;
  author: string;
  date: string;
  /** 仅用于拓扑图与列表的视觉语义 */
  tone?: CommitTone;
}

export interface Conflict {
  path: string;
  base: string | null;
  ours: string | null;
  theirs: string | null;
  /** 冲突对方的分支名，用于拼接 >>>>>>> 标记 */
  theirsLabel: string;
  /** 写入工作区、包含冲突标记的文件内容 */
  markerContent: string;
}

export interface MergeState {
  otherBranch: string;
  otherHead: string;
  origHead: string;
  /** 尚未解决的冲突；为空表示冲突已全部解决、等待 commit */
  conflicts: Conflict[];
  defaultMessage: string;
}

export interface ReflogEntry {
  sha: string;
  message: string;
}

export interface SessionState {
  commandsRun: number;
  failedCommands: number;
  violations: string[];
  decisionResolved: boolean;
  decisionWrong: number;
  hintsRevealed: number;
}

export interface GitState {
  caseId: string;
  commits: Record<string, Commit>;
  /** 种子提交与新建提交的插入顺序 */
  commitOrder: string[];
  /** 本地引用：refs/heads/<branch> 与 refs/remotes/origin/<branch> */
  refs: Record<string, string>;
  /** 远端仓库引用：refs/heads/<branch> */
  remoteRefs: Record<string, string>;
  head: { type: 'branch'; ref: string } | { type: 'detached'; sha: string };
  /** 暂存区完整快照（未解决冲突的路径不在其中） */
  stage: FileMap;
  /** 工作区完整快照 */
  working: FileMap;
  merge: MergeState | null;
  origHead: string | null;
  /** HEAD 的 reflog，最新在前 */
  reflog: ReflogEntry[];
  session: SessionState;
}

/** 冲突调解室中某个文件的“正确合并”方案与说明 */
export interface ConflictSpec {
  path: string;
  merged: string;
  mergedLabel: string;
  mergedNote: string;
  oursNote: string;
  theirsNote: string;
}

export interface EngineHooks {
  protectedBranches?: string[];
  /** 改写远端历史时是否必须使用 --force-with-lease（裸 --force 会被拒绝并记越界） */
  requireLease?: boolean;
  /** 演练仓库的主线分支名（默认 main），决定新提交画在哪条泳道、以及保护提示文案 */
  homeBranch?: string;
  /** 返回非空字符串表示 pre-push 校验失败 */
  pushGuard?: (state: GitState) => string | null;
  resolveSpecs?: Record<string, ConflictSpec>;
  remoteLabel?: string;
}

export type Tone = 'error' | 'success' | 'warn' | 'info';

export interface CommandResult {
  state: GitState;
  tone: Tone;
  output: string;
  /** 终端执行 clear 时由 UI 清屏 */
  clear?: boolean;
}

export function cloneState(state: GitState): GitState {
  return structuredClone(state);
}

export function emptySession(): SessionState {
  return {
    commandsRun: 0,
    failedCommands: 0,
    violations: [],
    decisionResolved: false,
    decisionWrong: 0,
    hintsRevealed: 0,
  };
}
