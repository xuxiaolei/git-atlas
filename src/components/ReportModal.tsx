import type { CaseDefinition, GoalResult } from '../data/types';
import { ArrowRight, Check, Compass, Flag, RotateCcw, Shield, Target, X } from './icons';
import { Modal } from './Modal';

export interface BadgeInfo {
  key: 'solved' | 'safe' | 'clean' | 'judge';
  label: string;
  desc: string;
  achieved: boolean;
}

interface ReportModalProps {
  def: CaseDefinition;
  goals: GoalResult[];
  badges: BadgeInfo[];
  commandLog: string[];
  onClose: () => void;
  onNext?: () => void;
  nextLabel?: string;
}

const badgeIcons = {
  solved: Target,
  safe: Shield,
  clean: RotateCcw,
  judge: Compass,
};

export function ReportModal({ def, goals, badges, commandLog, onClose, onNext, nextLabel }: ReportModalProps) {
  const recommended = def.plans.find((plan) => plan.kind === 'recommended');
  const achievedCount = badges.filter((badge) => badge.achieved).length;

  return (
    <Modal
      eyebrow={`事故复盘 / INCIDENT CLOSED · ${def.code}`}
      title={def.reportTitle}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            留在现场看看
          </button>
          {onNext ? (
            <button type="button" className="btn btn-primary" onClick={onNext}>
              {nextLabel ?? '继续'}
              <ArrowRight size={16} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              完成复盘
              <Check size={16} />
            </button>
          )}
        </>
      }
    >
      <div className="report-hero">
        <div>
          <p className="report-lede">{def.reportNote}</p>
          <div className="report-goal-line">
            <Check size={15} />
            <span>
              {goals.filter((g) => g.passed).length} / {goals.length} 项验收目标全部达成
            </span>
          </div>
        </div>
        <div className="report-seal" aria-label={`获得 ${achievedCount} / ${badges.length} 枚徽章`}>
          <span className="seal-number">{achievedCount}</span>
          <span className="seal-total">/ {badges.length}</span>
          <span className="seal-label">STAMPS</span>
        </div>
      </div>

      <div className="report-badges">
        {badges.map((badge) => {
          const Icon = badgeIcons[badge.key];
          return (
            <div key={badge.key} className={`report-badge ${badge.achieved ? 'is-achieved' : 'is-missed'}`}>
              <span className="report-badge-icon" aria-hidden="true">
                {badge.achieved ? <Icon size={18} /> : <X size={16} />}
              </span>
              <span className="report-badge-text">
                <strong>{badge.label}</strong>
                <small>{badge.desc}</small>
              </span>
            </div>
          );
        })}
      </div>

      <div className="report-columns">
        <section className="report-block">
          <h3 className="report-block-title">
            <span className="mono-index">A</span> 你的操作路径
          </h3>
          {commandLog.length > 0 ? (
            <ol className="report-command-log">
              {commandLog.map((command, index) => (
                <li key={`${command}-${index}`}>
                  <span className="log-index">{String(index + 1).padStart(2, '0')}</span>
                  <code>{command}</code>
                </li>
              ))}
            </ol>
          ) : (
            <p className="report-empty">本次会话没有命令记录（可能沿用了之前的解答）。</p>
          )}
        </section>

        <section className="report-block">
          <h3 className="report-block-title">
            <span className="mono-index">B</span> 推荐解法
          </h3>
          {recommended && (
            <ol className="report-solution">
              {recommended.steps.map((step, index) => (
                <li key={`${step}-${index}`}>
                  <code>{step}</code>
                </li>
              ))}
            </ol>
          )}
          <div className="report-constraints">
            <span className="constraint-title">
              <Flag size={14} /> 现场约束
            </span>
            <div className="constraint-tags">
              {def.constraints.slice(0, 4).map((c) => (
                <span key={c} className="constraint-tag">
                  {c}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="takeaway-strip">
        <span className="takeaway-label">带走的结论</span>
        <p>{def.takeaway}</p>
      </div>
    </Modal>
  );
}
