import type { CaseDefinition, PlanKind } from '../data/types';
import { ArrowRight, Flag, Shield } from './icons';
import { Modal } from './Modal';

interface PlanModalProps {
  def: CaseDefinition;
  onClose: () => void;
}

const kindMark: Record<PlanKind, string> = {
  recommended: 'RECOMMENDED',
  alternative: 'ALTERNATIVE',
  forbidden: 'DO NOT',
};

export function PlanModal({ def, onClose }: PlanModalProps) {
  return (
    <Modal
      eyebrow={`方案对比 / CASE FILE · ${def.code}`}
      title="同一场事故，三种走法"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <span className="modal-foot-note">
            <Shield size={15} /> 验收看最终状态与约束，不要求逐字一致；但越界操作会被记录。
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            回到现场
            <ArrowRight size={16} />
          </button>
        </>
      }
    >
      <div className="plan-list">
        {def.plans.map((plan) => (
          <article key={plan.kind} className={`plan-card plan-${plan.kind}`}>
            <div className="plan-head">
              <span className={`plan-badge plan-badge-${plan.kind}`}>
                {plan.kind === 'forbidden' ? <Flag size={13} /> : null}
                {plan.badge}
                <span className="plan-kind-mark">{kindMark[plan.kind]}</span>
              </span>
              <h3 className="plan-title">{plan.title}</h3>
              <p className="plan-summary">{plan.summary}</p>
            </div>
            <ol className="plan-steps">
              {plan.steps.map((step, index) => (
                <li key={`${step}-${index}`}>
                  <code>{step}</code>
                </li>
              ))}
            </ol>
            <p className="plan-note">{plan.note}</p>
          </article>
        ))}
      </div>
      <div className="takeaway-strip">
        <span className="takeaway-label">本案口诀</span>
        <p>{def.takeaway}</p>
      </div>
    </Modal>
  );
}
