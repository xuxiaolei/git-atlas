import type { ConflictSpec, GitState } from '../sim/model';

/** 事故现场支持的全部案例编号：合并 M / 回滚 R / 重置 S / 强制推送 F */
export type CaseId =
  | 'm1'
  | 'm2'
  | 'm3'
  | 'r1'
  | 'r2'
  | 'r3'
  | 's1'
  | 's2'
  | 's3'
  | 'f1'
  | 'f2'
  | 'f3';

/** 事故现场的四个篇章 */
export type ScenarioModuleId = 'merge' | 'revert' | 'reset' | 'force';

export type CaseAccent = 'coral' | 'amber' | 'teal' | 'blue' | 'indigo' | 'ink';

export interface GoalDef {
  id: string;
  label: string;
  check: (state: GitState) => boolean;
}

export interface DecisionOption {
  id: string;
  title: string;
  code?: string;
  correct: boolean;
  explain: string;
}

export interface DecisionDef {
  eyebrow: string;
  question: string;
  options: DecisionOption[];
  successNote: string;
}

export interface HintStep {
  text: string;
  command?: string;
}

export interface HintDef {
  l1: string;
  l2: HintStep[];
  l3: HintStep[];
}

export type PlanKind = 'recommended' | 'alternative' | 'forbidden';

export interface PlanDef {
  kind: PlanKind;
  badge: string;
  title: string;
  summary: string;
  steps: string[];
  note: string;
}

export interface CaseDefinition {
  id: CaseId;
  /** 所属篇章 */
  module: ScenarioModuleId;
  code: string;
  index: string;
  title: string;
  hook: string;
  summary: string;
  constraints: string[];
  brief: string[];
  rules: string[];
  tags: string[];
  duration: string;
  difficulty: string;
  accent: CaseAccent;
  /** 案例开始时 HEAD 所在的工作分支（如 main / release/1.9 / feat/...） */
  workBranch: string;
  /** 配套功能分支（合并 / 回滚类案例使用；个人分支或发布线案例可省略） */
  featureBranch?: string;
  protectedBranches: string[];
  goals: GoalDef[];
  decision: DecisionDef;
  hints: HintDef;
  plans: PlanDef[];
  takeaway: string;
  reportTitle: string;
  reportNote: string;
  initialState: GitState;
  /** 改写远端历史时是否要求使用 --force-with-lease（裸 --force 会被策略拒绝） */
  requireLease?: boolean;
  pushGuard?: (state: GitState) => string | null;
  resolveSpecs?: Record<string, ConflictSpec>;
}

export interface GoalResult {
  id: string;
  label: string;
  passed: boolean;
}
