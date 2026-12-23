import { useState } from 'react';
import type { CaseDefinition, DecisionOption } from '../data/types';
import { AlertTriangle, ArrowRight } from './icons';
import { Modal } from './Modal';

interface DecisionModalProps {
  def: CaseDefinition;
  onChoose: (optionId: string) => DecisionOption;
}

const LETTERS = ['A', 'B', 'C', 'D'];

export function DecisionModal({ def, onChoose }: DecisionModalProps) {
  const [wrong, setWrong] = useState<DecisionOption | null>(null);

  const handle = (optionId: string) => {
    const option = onChoose(optionId);
    if (!option.correct) setWrong(option);
  };

  return (
    <Modal eyebrow={def.decision.eyebrow} title={`${def.code} · 先判断，再动手`} size="lg" dismissible={false}>
      <p className="decision-lead">{def.decision.question}</p>
      <div className="decision-options">
        {def.decision.options.map((option, index) => (
          <button
            key={option.id}
            type="button"
            className={`decision-option ${wrong?.id === option.id ? 'is-wrong' : ''}`}
            onClick={() => handle(option.id)}
          >
            <span className="decision-letter" aria-hidden="true">
              {LETTERS[index]}
            </span>
            <span className="decision-option-main">
              <span className="decision-option-title">{option.title}</span>
              {option.code && <code className="decision-code">{option.code}</code>}
            </span>
            <ArrowRight size={18} className="decision-arrow" />
          </button>
        ))}
      </div>
      <div className="decision-feedback-slot" aria-live="polite">
        {wrong && (
          <div className="decision-feedback is-wrong" role="alert">
            <AlertTriangle size={18} />
            <div>
              <strong>这个方向会踩坑</strong>
              <p>{wrong.explain}</p>
              <span>再想一步，换一个选项。</span>
            </div>
          </div>
        )}
      </div>
      <p className="decision-footnote">选对方向后终端才会解锁；选错不拦路，但会影响「判断准确」徽章。</p>
    </Modal>
  );
}
