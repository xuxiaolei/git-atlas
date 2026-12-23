import { useEffect, useState } from 'react';
import type { ConflictChoice } from '../sim/engine';
import type { GitState } from '../sim/model';
import type { CaseDefinition } from '../data/types';
import { AlertTriangle, Check, GitMerge } from './icons';
import { Modal } from './Modal';

interface ConflictModalProps {
  def: CaseDefinition;
  state: GitState;
  onResolve: (path: string, choice: ConflictChoice) => void;
  onClose: () => void;
}

export function ConflictModal({ def, state, onResolve, onClose }: ConflictModalProps) {
  const conflicts = state.merge?.conflicts ?? [];
  const [activePath, setActivePath] = useState<string>(conflicts[0]?.path ?? '');
  const [choice, setChoice] = useState<ConflictChoice | null>(null);

  useEffect(() => {
    if (conflicts.length > 0 && !conflicts.some((c) => c.path === activePath)) {
      setActivePath(conflicts[0].path);
      setChoice(null);
    }
  }, [conflicts, activePath]);

  if (conflicts.length === 0) return null;
  const conflict = conflicts.find((c) => c.path === activePath) ?? conflicts[0];
  const spec = def.resolveSpecs?.[conflict.path];

  const options: { id: ConflictChoice; badge: string; title: string; content: string | null; disabled?: boolean }[] = [
    { id: 'ours', badge: 'OURS · HEAD', title: '只保留 main 版本', content: conflict.ours },
    { id: 'theirs', badge: 'THEIRS', title: `只保留 ${conflict.theirsLabel} 版本`, content: conflict.theirs },
    {
      id: 'merged',
      badge: 'MERGED · 手动整合',
      title: spec?.mergedLabel ?? '整合两边逻辑',
      content: spec?.merged ?? null,
      disabled: !spec,
    },
  ];

  return (
    <Modal
      eyebrow={`冲突调解室 / CONFLICT RESOLUTION · ${def.code}`}
      title={conflict.path}
      size="xl"
      onClose={onClose}
      className="conflict-modal"
    >
      <div className="conflict-intro">
        <span className="conflict-icon" aria-hidden="true">
          <GitMerge size={18} />
        </span>
        <p>
          Git 无法自动判断两边逻辑如何共存，所以把冲突留给了你。
          <strong>选择最终文件内容</strong>，等价于「编辑文件去掉冲突标记 → <code>git add {conflict.path}</code>」。
          选完后还需要 <code>git commit</code> 或 <code>git merge --continue</code> 才能完成合并。
        </p>
      </div>

      {conflicts.length > 1 && (
        <div className="conflict-tabs" role="tablist" aria-label="冲突文件">
          {conflicts.map((item) => (
            <button
              key={item.path}
              type="button"
              role="tab"
              aria-selected={item.path === conflict.path}
              className={`conflict-tab ${item.path === conflict.path ? 'is-active' : ''}`}
              onClick={() => {
                setActivePath(item.path);
                setChoice(null);
              }}
            >
              {item.path}
            </button>
          ))}
        </div>
      )}

      <div className="conflict-options" role="radiogroup" aria-label="选择冲突解决方案">
        {options.map((option) => {
          const selected = choice === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              className={`conflict-option ${selected ? 'is-selected' : ''} ${option.id === 'merged' ? 'is-merged' : ''}`}
              onClick={() => setChoice(option.id)}
            >
              <span className="conflict-option-head">
                <span className="conflict-radio" aria-hidden="true">
                  {selected && <Check size={12} />}
                </span>
                <span className="conflict-option-titles">
                  <span className="conflict-badge">{option.badge}</span>
                  <span className="conflict-option-title">{option.title}</span>
                </span>
              </span>
              <pre className="conflict-code" tabIndex={0}>
                <code>{option.content ?? '（该文件在所选分支中不存在）'}</code>
              </pre>
            </button>
          );
        })}
      </div>

      <div className="conflict-warning">
        <AlertTriangle size={16} />
        <span>
          预览里的 <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code> / <code>=======</code> / <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code> 标记一旦被带进
          HEAD，pre-push 校验会直接拦截；只保留一边虽然能提交，却可能丢掉另一边的能力。
        </span>
      </div>

      <div className="conflict-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          先不处理，回到终端
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!choice}
          onClick={() => choice && onResolve(conflict.path, choice)}
        >
          <Check size={16} />
          {choice ? `采用「${options.find((o) => o.id === choice)?.title}」并暂存` : '先选择一个方案'}
        </button>
      </div>
    </Modal>
  );
}
