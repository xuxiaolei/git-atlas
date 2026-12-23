import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CaseDefinition, DecisionOption, HintStep } from '../data/types';
import {
  allGoalsPassed,
  answerDecision,
  evaluateGoals,
  markHintRevealed,
  resetCase,
  resolveCaseConflict,
  runCaseCommand,
} from '../data/cases';
import { casesOfModule, moduleOf, moduleOfCase, nextCaseOf } from '../data/catalog';
import type { GitState } from '../sim/model';
import type { ConflictChoice } from '../sim/engine';
import {
  clearStoredSession,
  loadSession,
  recordCompletion,
  saveSession,
  type ProgressState,
  type TerminalLine,
} from '../lib/storage';
import { BADGE_ICONS, achievedBadgeCount, computeBadges } from '../lib/badges';
import { CommitGraph } from '../components/CommitGraph';
import { Terminal, promptForState } from '../components/Terminal';
import { DecisionModal } from '../components/DecisionModal';
import { ConflictModal } from '../components/ConflictModal';
import { PlanModal } from '../components/PlanModal';
import { ReportModal } from '../components/ReportModal';
import { Modal } from '../components/Modal';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  CornerDownRight,
  Dot,
  FileText,
  Flag,
  GitMerge,
  Layers,
  Lightbulb,
  RotateCcw,
  Shield,
  Target,
} from '../components/icons';

interface CasePageProps {
  def: CaseDefinition;
  progress: ProgressState;
  onProgressChange: () => void;
}

type ModalState =
  | null
  | { type: 'decision' }
  | { type: 'conflict' }
  | { type: 'plan' }
  | { type: 'report' }
  | { type: 'reset' };

type HintLevel = 'l1' | 'l2' | 'l3';

const HINT_LEVELS: HintLevel[] = ['l1', 'l2', 'l3'];

interface WorkspaceBoot {
  state: GitState;
  lines: TerminalLine[];
  nextLineId: number;
}

/**
 * 生成终端开场白。
 * @param def 当前案例定义
 * @returns 初始的系统提示行（id 从 1 开始）
 */
function initialLines(def: CaseDefinition): TerminalLine[] {
  return [
    { id: 1, kind: 'system', tone: 'muted', text: `GitAtlas 模拟环境就绪 · ${def.code} ${def.title}` },
    {
      id: 2,
      kind: 'system',
      tone: 'muted',
      text: '这是一个隔离的演练仓库，可以放心执行 git reset --hard、git push 等命令。先试试 git status，卡住了再展开左侧「分级提示」。',
    },
  ];
}

/**
 * 恢复或初始化本案工作区：优先读回本地会话，否则从案例初始仓库开始。
 * @param def 当前案例定义
 * @returns 初始状态、终端行与下一个行号
 */
function bootWorkspace(def: CaseDefinition): WorkspaceBoot {
  const stored = loadSession(def.id);
  if (stored) {
    return {
      state: stored.state,
      lines: stored.lines.length > 0 ? stored.lines : initialLines(def),
      nextLineId: stored.nextLineId,
    };
  }
  return { state: resetCase(def), lines: initialLines(def), nextLineId: 3 };
}

export function CasePage({ def, progress, onProgressChange }: CasePageProps) {
  const navigate = useNavigate();
  const [boot] = useState<WorkspaceBoot>(() => bootWorkspace(def));

  const [state, setState] = useState<GitState>(boot.state);
  const [lines, setLines] = useState<TerminalLine[]>(boot.lines);
  const nextLineIdRef = useRef(boot.nextLineId);
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const [modal, setModal] = useState<ModalState>(() =>
    boot.state.session.decisionResolved ? null : { type: 'decision' },
  );
  const [hints, setHints] = useState<Record<HintLevel, boolean>>({ l1: false, l2: false, l3: false });
  /** 记录上一次的「全部达成」状态，用于只在首次达成时弹出复盘 */
  const solvedRef = useRef<boolean | null>(null);

  const goals = useMemo(() => evaluateGoals(def, state), [def, state]);
  const solved = allGoalsPassed(goals);
  const badges = useMemo(() => computeBadges(state, goals), [state, goals]);
  const earnedBadges = achievedBadgeCount(badges);
  const passedCount = goals.filter((goal) => goal.passed).length;
  const locked = !state.session.decisionResolved;
  const conflicts = state.merge?.conflicts ?? [];
  const hintCount = HINT_LEVELS.filter((level) => hints[level]).length;
  const conflictCount = conflicts.length;

  const pushLines = useCallback((incoming: Omit<TerminalLine, 'id'>[]) => {
    const stamped: TerminalLine[] = incoming.map((line) => ({ ...line, id: nextLineIdRef.current++ }));
    setLines((prev) => [...prev, ...stamped]);
  }, []);

  /* 会话持久化 */
  useEffect(() => {
    saveSession(def.id, state, lines, nextLineIdRef.current);
  }, [def.id, state, lines]);

  /* 首次全部达成：记录进度并弹出复盘 */
  useEffect(() => {
    if (solvedRef.current === null) {
      solvedRef.current = solved;
      return;
    }
    if (solved && !solvedRef.current) {
      recordCompletion(def.id, earnedBadges, state.session.commandsRun);
      onProgressChange();
      setModal({ type: 'report' });
    }
    solvedRef.current = solved;
  }, [solved, state, earnedBadges, def.id, onProgressChange]);

  const handleSubmit = () => {
    if (locked) return;
    const raw = input.trim();
    if (!raw) return;
    const prompt = promptForState(state);
    const result = runCaseCommand(def, state, raw);
    setInput('');
    if (result.clear) {
      setLines([]);
      return;
    }
    pushLines([
      { kind: 'command', text: raw, prompt },
      ...(result.output ? [{ kind: 'output' as const, tone: result.tone, text: result.output }] : []),
    ]);
    setState(result.state);
  };

  const handleDecision = (optionId: string): DecisionOption => {
    const { state: next, option, correct } = answerDecision(def, state, optionId);
    if (correct) {
      pushLines([{ kind: 'system', text: `[判断通过] ${def.decision.successNote}` }]);
      setState(next);
      setModal(null);
    } else {
      setState(next);
    }
    return option;
  };

  const handleResolve = (path: string, choice: ConflictChoice) => {
    try {
      const outcome = resolveCaseConflict(def, state, path, choice);
      pushLines([
        { kind: 'command', text: `git add ${path}`, prompt: promptForState(state) },
        {
          kind: 'output',
          tone: outcome.remaining === 0 ? 'success' : 'info',
          text: outcome.message,
        },
      ]);
      setState(outcome.state);
      setModal(null);
    } catch (error) {
      pushLines([
        {
          kind: 'output',
          tone: 'error',
          text: error instanceof Error ? error.message : '解决冲突时出现未知错误。',
        },
      ]);
      setModal(null);
    }
  };

  const revealHint = (level: HintLevel) => {
    if (hints[level]) return;
    setHints((prev) => ({ ...prev, [level]: true }));
    setState((prev) => markHintRevealed(prev));
  };

  const fillCommand = (command: string) => {
    setInput(command);
    if (locked) {
      setModal({ type: 'decision' });
      return;
    }
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const end = command.length;
      el.setSelectionRange(end, end);
    });
  };

  const handleReset = () => {
    clearStoredSession(def.id);
    const fresh = resetCase(def);
    nextLineIdRef.current = 3;
    solvedRef.current = false;
    setState(fresh);
    setLines(initialLines(def));
    setInput('');
    setHints({ l1: false, l2: false, l3: false });
    setModal({ type: 'decision' });
    onProgressChange();
  };

  const mod = moduleOfCase(def);
  const moduleCases = casesOfModule(def.module);
  const nextCase = nextCaseOf(def.id);
  const nextModule = nextCase && nextCase.module !== def.module ? moduleOf(nextCase.module) : null;
  const commandLog = lines.filter((line) => line.kind === 'command').map((line) => line.text);

  const renderHintSteps = (steps: HintStep[]) => (
    <ol className="hint-steps">
      {steps.map((step, index) => {
        const cmd = step.command;
        return (
          <li key={step.text} className="hint-step">
            <span className="hint-step-text">
              <span className="hint-step-idx" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{step.text}</span>
            </span>
            {cmd && (
              <span className="hint-cmd-row">
                <code className="hint-cmd">{cmd}</code>
                <button
                  type="button"
                  className="hint-fill"
                  onClick={() => fillCommand(cmd)}
                  title={locked ? '先完成现场判断，再填入终端' : '把这条命令填入终端输入框'}
                >
                  <CornerDownRight size={13} /> 填入终端
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className={`page case-page accent-${def.accent}`}>
      {/* ---------------------------------------------------------------- */}
      {/* 顶部：返回 + 案例切换                                             */}
      {/* ---------------------------------------------------------------- */}
      <div className="case-bar">
        <Link to="/tasks" className="crumb">
          <ArrowLeft size={15} /> 场景任务 / 事故现场 · {mod.short}
        </Link>
        <div className="case-tabs" role="navigation" aria-label={`切换${mod.short}内的案例`}>
          {moduleCases.map((item) => {
            const done = Boolean(progress.cases[item.id]?.completed);
            const active = item.id === def.id;
            return (
              <Link
                key={item.id}
                to={`/cases/${item.id}`}
                className={`case-tab ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                aria-current={active ? 'page' : undefined}
                title={done ? `${item.code} 已通关` : `${item.code} 待处理`}
              >
                <span className="tab-dot" aria-hidden="true" />
                {item.code}
              </Link>
            );
          })}
        </div>
      </div>

      {/* ---------------------------------------------------------------- */}
      {/* 案例头图区                                                        */}
      {/* ---------------------------------------------------------------- */}
      <section className="case-hero" aria-labelledby="case-title">
        <div className="case-hero-copy">
          <p className="eyebrow">
            事故现场 · {mod.short} / CASE FILE · {def.code} / {def.index}
          </p>
          <h1 id="case-title">{def.title}</h1>
          <p className="case-lede">{def.summary}</p>
          <div className="chip-row" aria-label="现场约束">
            {def.constraints.map((constraint) => (
              <span key={constraint} className="constraint-chip">
                <Flag size={12} />
                {constraint}
              </span>
            ))}
          </div>
        </div>

        <div className="case-hero-side">
          <div className="score-box">
            <div className="score-row">
              <span className="score-label">验收目标</span>
              <span className="score-value">
                {passedCount}
                <em> / {goals.length}</em>
              </span>
            </div>
            <div
              className="meter"
              role="progressbar"
              aria-label="验收目标完成度"
              aria-valuemin={0}
              aria-valuemax={goals.length}
              aria-valuenow={passedCount}
            >
              <span style={{ transform: `scaleX(${goals.length > 0 ? passedCount / goals.length : 0})` }} />
            </div>
            <div className="score-badges" aria-label={`已获得 ${earnedBadges} / ${badges.length} 枚徽章`}>
              {badges.map((badge) => {
                const Icon = BADGE_ICONS[badge.key];
                return (
                  <span
                    key={badge.key}
                    className={`mini-badge ${badge.achieved ? 'is-on' : ''}`}
                    title={`${badge.label}：${badge.desc}`}
                  >
                    <Icon size={13} />
                    {badge.label}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="hero-tools">
            {solved && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'report' })}>
                <Target size={15} /> 查看复盘
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'plan' })}>
              <Layers size={15} /> 方案对比
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'reset' })}>
              <RotateCcw size={14} /> 重开案例
            </button>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 案情简报 + 现场规则                                               */}
      {/* ---------------------------------------------------------------- */}
      <section className="case-brief" aria-label="案情简报与现场规则">
        <div className="brief-col">
          <h2 className="brief-title">
            <FileText size={14} /> 案情简报
          </h2>
          {def.brief.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <div className="brief-col">
          <h2 className="brief-title">
            <Shield size={14} /> 现场规则
          </h2>
          <ul className="rules-list">
            {def.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 工作区                                                            */}
      {/* ---------------------------------------------------------------- */}
      <div className="workspace">
        <aside className="ws-side">
          {/* 提交拓扑 */}
          <section className="panel graph-panel" aria-labelledby="graph-title">
            <header className="panel-head">
              <h2 id="graph-title">
                <GitMerge size={15} /> 提交拓扑
              </h2>
              <span className="panel-meta">LIVE</span>
            </header>
            <CommitGraph state={state} solved={solved} />
            <div className="graph-legend" aria-label="图例">
              <span className="legend-item">
                <i className="legend-dot is-normal" aria-hidden="true" /> 主线提交
              </span>
              <span className="legend-item">
                <i className="legend-dot is-feature" aria-hidden="true" /> 功能分支
              </span>
              <span className="legend-item">
                <i className="legend-dot is-merge" aria-hidden="true" /> 合并提交
              </span>
              <span className="legend-item">
                <i className="legend-dot is-danger" aria-hidden="true" /> 异常提交
              </span>
              <span className="legend-item">
                <i className="legend-dot is-revert" aria-hidden="true" /> 回滚提交
              </span>
            </div>
            <p className="graph-hint">点击节点可查看 SHA、父提交与变更文件；虚线表示第二父提交，可点击父提交胶囊跳转。</p>
          </section>

          {/* 验收目标 */}
          <section className="panel goals-panel" aria-labelledby="goals-title">
            <header className="panel-head">
              <h2 id="goals-title">
                <Target size={15} /> 验收目标
              </h2>
              <span className="panel-meta">
                {passedCount} / {goals.length} 达成
              </span>
            </header>
            <ul className="goal-list">
              {goals.map((goal) => (
                <li key={goal.id} className={`goal-item ${goal.passed ? 'is-pass' : ''}`}>
                  <span className="goal-mark" aria-hidden="true">
                    {goal.passed ? <Check size={12} /> : <Dot size={8} />}
                  </span>
                  <span className="goal-label">{goal.label}</span>
                  <span className="goal-state">{goal.passed ? '达成' : '待达成'}</span>
                </li>
              ))}
            </ul>
            <p className="goals-note">目标按最终仓库状态实时校验，不比对命令写法。全部达成后自动弹出复盘。</p>
          </section>

          {/* 分级提示 */}
          <section className="panel hints-panel" aria-labelledby="hints-title">
            <header className="panel-head">
              <h2 id="hints-title">
                <Lightbulb size={15} /> 分级提示
              </h2>
              <span className="panel-meta">{hintCount} / 3 已展开</span>
            </header>
            <p className="hints-note">先自己想，卡住了再逐级展开；展开提示不会影响徽章。</p>
            <div className="hint-stack">
              {hints.l1 ? (
                <div className="hint-block">
                  <div className="hint-block-head">
                    <span>LEVEL 1 · 思路</span>
                    <Check size={13} />
                  </div>
                  <p>{def.hints.l1}</p>
                </div>
              ) : (
                <button type="button" className="hint-reveal" onClick={() => revealHint('l1')} aria-expanded={false}>
                  <span className="hint-level" aria-hidden="true">
                    L1
                  </span>
                  <span className="hint-reveal-text">
                    先给个思路 <em>· 方向提示，不剧透命令</em>
                  </span>
                  <ChevronDown size={16} />
                </button>
              )}

              {hints.l2 ? (
                <div className="hint-block">
                  <div className="hint-block-head">
                    <span>LEVEL 2 · 步骤</span>
                    <Check size={13} />
                  </div>
                  {renderHintSteps(def.hints.l2)}
                </div>
              ) : (
                <button type="button" className="hint-reveal" onClick={() => revealHint('l2')} aria-expanded={false}>
                  <span className="hint-level" aria-hidden="true">
                    L2
                  </span>
                  <span className="hint-reveal-text">
                    展开操作步骤 <em>· {def.hints.l2.length} 步，附参考命令</em>
                  </span>
                  <ChevronDown size={16} />
                </button>
              )}

              {hints.l3 ? (
                <div className="hint-block">
                  <div className="hint-block-head">
                    <span>LEVEL 3 · 命令清单</span>
                    <Check size={13} />
                  </div>
                  {renderHintSteps(def.hints.l3)}
                </div>
              ) : (
                <button type="button" className="hint-reveal" onClick={() => revealHint('l3')} aria-expanded={false}>
                  <span className="hint-level" aria-hidden="true">
                    L3
                  </span>
                  <span className="hint-reveal-text">
                    展开完整命令清单 <em>· 逐步照做即可通关</em>
                  </span>
                  <ChevronDown size={16} />
                </button>
              )}
            </div>
          </section>
        </aside>

        <div className="ws-main">
          <Terminal
            def={def}
            state={state}
            lines={lines}
            input={input}
            inputRef={inputRef}
            locked={locked}
            onInputChange={setInput}
            onSubmit={handleSubmit}
            onUnlockRequest={() => setModal({ type: 'decision' })}
            onOpenConflict={() => setModal({ type: 'conflict' })}
          />
          <div className="ws-meta" aria-label="本案信息">
            <span className="ws-meta-item">
              <Clock size={14} /> {def.duration}
            </span>
            <span className="ws-meta-item">难度 · {def.difficulty}</span>
            <span className="ws-meta-item">工作分支 · {def.workBranch}</span>
            {def.featureBranch && <span className="ws-meta-item">配套分支 · {def.featureBranch}</span>}
            <span className="ws-meta-item">已执行 {state.session.commandsRun} 条命令</span>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------------- */}
      {/* 弹窗                                                              */}
      {/* ---------------------------------------------------------------- */}
      {modal?.type === 'decision' && <DecisionModal def={def} onChoose={handleDecision} />}

      {modal?.type === 'conflict' && conflictCount > 0 && (
        <ConflictModal def={def} state={state} onResolve={handleResolve} onClose={() => setModal(null)} />
      )}

      {modal?.type === 'plan' && <PlanModal def={def} onClose={() => setModal(null)} />}

      {modal?.type === 'report' && (
        <ReportModal
          def={def}
          goals={goals}
          badges={badges}
          commandLog={commandLog}
          onClose={() => setModal(null)}
          onNext={nextCase ? () => navigate(`/cases/${nextCase.id}`) : undefined}
          nextLabel={
            nextCase
              ? nextModule
                ? `进入${nextModule.short} · ${nextCase.code}`
                : `下一案 ${nextCase.code}`
              : undefined
          }
        />
      )}

      {modal?.type === 'reset' && (
        <Modal
          eyebrow={`重开案例 / RESET CASE · ${def.code}`}
          title="要清空当前现场吗？"
          size="md"
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setModal(null)}>
                继续处理
              </button>
              <button type="button" className="btn btn-primary" onClick={handleReset}>
                <RotateCcw size={15} /> 确认重开
              </button>
            </>
          }
        >
          <p className="reset-note">
            重开会清空本案的命令记录、冲突进度与目标完成情况，并把仓库恢复到 <code>{def.code}</code> 的初始状态；
            已获得的通关记录会保留。
          </p>
        </Modal>
      )}
    </div>
  );
}
