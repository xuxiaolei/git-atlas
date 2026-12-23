import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { CaseDefinition } from '../data/types';
import type { GitState } from '../sim/model';
import type { TerminalLine } from '../lib/storage';
import { branchNameFromRef, currentBranch } from '../sim/revisions';
import { AlertTriangle, GitMerge, Lock, Terminal as TerminalIcon } from './icons';

interface TerminalProps {
  def: CaseDefinition;
  state: GitState;
  lines: TerminalLine[];
  input: string;
  inputRef: RefObject<HTMLInputElement | null>;
  locked: boolean;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
  onUnlockRequest: () => void;
  onOpenConflict: (path?: string) => void;
}

function displayTone(tone?: TerminalLine['tone']): string {
  if (!tone || tone === 'success') return 'tone-normal';
  return `tone-${tone}`;
}

export function Terminal({ def, state, lines, input, inputRef, locked, onInputChange, onSubmit, onUnlockRequest, onOpenConflict }: TerminalProps) {
  const outputRef = useRef<HTMLDivElement>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const draftRef = useRef('');

  const commandHistory = useMemo(() => lines.filter((line) => line.kind === 'command').map((line) => line.text), [lines]);
  const branch = currentBranch(state) ?? 'HEAD';
  const headPrompt = state.merge && state.merge.conflicts.length > 0 ? `${branch}*` : branch;
  const conflicts = state.merge?.conflicts ?? [];

  useEffect(() => {
    const el = outputRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  useEffect(() => {
    if (!locked) inputRef.current?.focus({ preventScroll: true });
  }, [locked, inputRef]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!locked) {
        onSubmit();
        setHistoryIndex(null);
        draftRef.current = '';
      }
      return;
    }
    if (locked || commandHistory.length === 0) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (historyIndex === null) {
        draftRef.current = input;
        const next = commandHistory.length - 1;
        setHistoryIndex(next);
        onInputChange(commandHistory[next]);
      } else if (historyIndex > 0) {
        const next = historyIndex - 1;
        setHistoryIndex(next);
        onInputChange(commandHistory[next]);
      }
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex === null) return;
      if (historyIndex < commandHistory.length - 1) {
        const next = historyIndex + 1;
        setHistoryIndex(next);
        onInputChange(commandHistory[next]);
      } else {
        setHistoryIndex(null);
        onInputChange(draftRef.current);
      }
    }
  };

  return (
    <section className="terminal-panel" aria-label="Git 模拟终端">
      <header className="terminal-bar">
        <div className="terminal-bar-left">
          <span className="terminal-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <TerminalIcon size={15} />
          <span className="terminal-title">zsh — git-atlas / {def.code}</span>
        </div>
        <div className="terminal-bar-right">
          <span className="terminal-chip">
            <span className={`status-dot ${conflicts.length > 0 ? 'is-warn' : ''}`} aria-hidden="true" />
            {conflicts.length > 0 ? 'MERGING' : 'SIMULATED'}
          </span>
        </div>
      </header>

      {conflicts.length > 0 && (
        <div className="terminal-banner banner-conflict" role="status">
          <AlertTriangle size={17} />
          <div className="banner-text">
            <strong>合并冲突待解决</strong>
            <span>{conflicts.map((c) => c.path).join('、')} 含有冲突标记，工作区与暂存区已暂停。</span>
          </div>
          <button type="button" className="banner-btn" onClick={() => onOpenConflict(conflicts[0].path)}>
            解决冲突
          </button>
        </div>
      )}

      {state.merge && conflicts.length === 0 && (
        <div className="terminal-banner banner-ready" role="status">
          <GitMerge size={17} />
          <div className="banner-text">
            <strong>冲突已全部解决并暂存</strong>
            <span>
              运行 <code>git commit -m &quot;合并说明&quot;</code> 或 <code>git merge --continue</code> 完成合并。
            </span>
          </div>
        </div>
      )}

      {state.session.violations.length > 0 && (
        <div className="terminal-banner banner-violation" role="status">
          <Lock size={16} />
          <div className="banner-text">
            <strong>越界操作已触发</strong>
            <span>强推被保护分支或仓库策略拒绝并记入现场记录，会影响「零越界」徽章。</span>
          </div>
        </div>
      )}

      <div className="terminal-output" ref={outputRef} role="log" aria-live="polite" aria-label="终端输出" onClick={() => !locked && inputRef.current?.focus({ preventScroll: true })}>
        {lines.map((line) => {
          if (line.kind === 'command') {
            return (
              <div key={line.id} className="term-command">
                <span className="term-prompt" aria-hidden="true">
                  <span className="term-prompt-branch">{line.prompt ?? branch}</span>
                  <span className="term-prompt-glyph">❯</span>
                </span>
                <span className="term-command-text">{line.text}</span>
              </div>
            );
          }
          if (line.kind === 'system') {
            return (
              <div key={line.id} className={`term-system ${line.tone === 'muted' ? 'is-muted' : ''}`}>
                {line.text}
              </div>
            );
          }
          return (
            <pre key={line.id} className={`term-output ${displayTone(line.tone)}`}>
              {line.text}
            </pre>
          );
        })}
      </div>

      <div className={`terminal-input-row ${locked ? 'is-locked' : ''}`}>
        {locked ? (
          <div className="terminal-lock">
            <Lock size={16} />
            <span>终端已锁定：先完成现场判断，选对方向再动手。</span>
            <button type="button" className="banner-btn" onClick={onUnlockRequest}>
              打开判断
            </button>
          </div>
        ) : (
          <>
            <label htmlFor="git-terminal-input" className="sr-only">
              输入 Git 命令
            </label>
            <span className="term-prompt term-input-prompt" aria-hidden="true">
              <span className="term-prompt-branch">{headPrompt}</span>
              <span className="term-prompt-glyph">❯</span>
            </span>
            <input
              id="git-terminal-input"
              ref={inputRef}
              className="terminal-input"
              type="text"
              value={input}
              onChange={(event) => {
                setHistoryIndex(null);
                onInputChange(event.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder="输入 git 命令，Enter 执行；↑↓ 翻历史，help 看支持列表"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-describedby="terminal-helper"
            />
          </>
        )}
      </div>
      <p id="terminal-helper" className="terminal-helper">
        隔离的浏览器模拟器，不会触碰真实仓库。执行中的命令：<code>git status</code>、<code>git log --oneline --all</code>、<code>git reset --soft HEAD~1</code>、<code>git push --force-with-lease</code> 等。
      </p>
    </section>
  );
}

export function promptForState(state: GitState): string {
  if (state.head.type === 'branch') return branchNameFromRef(state.head.ref);
  return state.head.sha.slice(0, 7);
}
