import type { GitState, Tone } from '../sim/model';

export interface CaseProgress {
  completed: boolean;
  bestBadges: number;
  bestCommands: number;
  completions: number;
  updatedAt: string;
}

export interface ProgressState {
  version: number;
  cases: Record<string, CaseProgress>;
}

const PROGRESS_KEY = 'gitatlas.progress.v1';
const SESSION_VERSION = 4;

const emptyProgress = (): ProgressState => ({ version: 1, cases: {} });

export function loadProgress(): ProgressState {
  if (typeof window === 'undefined') return emptyProgress();
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw) as ProgressState;
    if (!parsed || parsed.version !== 1 || typeof parsed.cases !== 'object') return emptyProgress();
    return parsed;
  } catch {
    return emptyProgress();
  }
}

function persistProgress(progress: ProgressState): void {
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // 本地存储不可用时静默降级，仅影响进度记忆
  }
}

export function recordCompletion(caseId: string, badges: number, commands: number): ProgressState {
  const progress = loadProgress();
  const prev = progress.cases[caseId];
  progress.cases[caseId] = {
    completed: true,
    bestBadges: Math.max(prev?.bestBadges ?? 0, badges),
    bestCommands: prev?.bestCommands ? Math.min(prev.bestCommands, Math.max(commands, 1)) : Math.max(commands, 1),
    completions: (prev?.completions ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  persistProgress(progress);
  return progress;
}

export interface TerminalLine {
  id: number;
  kind: 'command' | 'output' | 'system';
  tone?: Tone | 'muted';
  text: string;
  /** 仅 command 行使用：执行时的分支名或 HEAD */
  prompt?: string;
}

export interface StoredSession {
  version: number;
  state: GitState;
  lines: TerminalLine[];
  nextLineId: number;
}

function sessionKey(caseId: string): string {
  return `gitatlas.session.${caseId}`;
}

function looksLikeState(value: unknown): value is GitState {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<GitState>;
  return (
    typeof s.caseId === 'string' &&
    typeof s.commits === 'object' &&
    s.commits !== null &&
    Array.isArray(s.commitOrder) &&
    typeof s.refs === 'object' &&
    s.refs !== null &&
    typeof s.remoteRefs === 'object' &&
    s.remoteRefs !== null &&
    typeof s.stage === 'object' &&
    s.stage !== null &&
    typeof s.working === 'object' &&
    s.working !== null &&
    typeof s.head === 'object' &&
    s.head !== null &&
    Array.isArray(s.reflog) &&
    typeof s.session === 'object' &&
    s.session !== null
  );
}

export function loadSession(caseId: string): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(sessionKey(caseId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed || parsed.version !== SESSION_VERSION) return null;
    if (!looksLikeState(parsed.state) || parsed.state.caseId !== caseId) return null;
    if (!Array.isArray(parsed.lines) || typeof parsed.nextLineId !== 'number') return null;
    if (!Array.isArray(parsed.state.session.violations)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(caseId: string, state: GitState, lines: TerminalLine[], nextLineId: number): void {
  try {
    const payload: StoredSession = { version: SESSION_VERSION, state, lines, nextLineId };
    window.localStorage.setItem(sessionKey(caseId), JSON.stringify(payload));
  } catch {
    // 存储不可用时忽略
  }
}

export function clearStoredSession(caseId: string): void {
  try {
    window.localStorage.removeItem(sessionKey(caseId));
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/* 学习路线进度（标记已学站点）                                                 */
/* -------------------------------------------------------------------------- */

export interface LearningState {
  version: number;
  /** 已标记学会的 stage id 列表 */
  learned: string[];
}

const LEARNING_KEY = 'gitatlas.learning.v1';

function emptyLearning(): LearningState {
  return { version: 1, learned: [] };
}

export function loadLearning(): LearningState {
  if (typeof window === 'undefined') return emptyLearning();
  try {
    const raw = window.localStorage.getItem(LEARNING_KEY);
    if (!raw) return emptyLearning();
    const parsed = JSON.parse(raw) as LearningState;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.learned)) return emptyLearning();
    return { version: 1, learned: parsed.learned.filter((item): item is string => typeof item === 'string') };
  } catch {
    return emptyLearning();
  }
}

export function toggleLearned(stageId: string): LearningState {
  const current = loadLearning();
  const exists = current.learned.includes(stageId);
  const next: LearningState = {
    version: 1,
    learned: exists ? current.learned.filter((item) => item !== stageId) : [...current.learned, stageId],
  };
  try {
    window.localStorage.setItem(LEARNING_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用时仅本次会话生效
  }
  return next;
}
