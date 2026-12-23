import { useMemo, useState, type KeyboardEvent } from 'react';
import type { Commit, GitState } from '../sim/model';
import { allRefTips, collectReachable, decorationsFor, diffPaths, generationOf, subjectOf, treeOf } from '../sim/revisions';

interface PositionedCommit {
  sha: string;
  commit: Commit;
  col: number;
  x: number;
  y: number;
}

interface GraphLayout {
  nodes: PositionedCommit[];
  xBySha: Map<string, number>;
  yBySha: Map<string, number>;
}

const VIEW_W = 420;
const VIEW_H = 176;
const LANE_Y = [138, 88];
const PAD_LEFT = 24;
const PAD_RIGHT = 56;

function computeLayout(state: GitState, width = VIEW_W, left = PAD_LEFT, right = PAD_RIGHT, laneY = LANE_Y): GraphLayout {
  const reachable = collectReachable(state.commits, allRefTips(state));
  const memo = new Map<string, number>();
  const order = new Map(state.commitOrder.map((sha, index) => [sha, index]));
  const sorted = [...reachable]
    .map((sha) => ({ sha, commit: state.commits[sha], gen: generationOf(state.commits, sha, memo) }))
    .filter((item): item is { sha: string; commit: Commit; gen: number } => Boolean(item.commit))
    .sort((a, b) => a.gen - b.gen || a.commit.lane - b.commit.lane || (order.get(a.sha) ?? 0) - (order.get(b.sha) ?? 0));
  const n = sorted.length;
  const xBySha = new Map<string, number>();
  const yBySha = new Map<string, number>();
  const nodes: PositionedCommit[] = sorted.map((item, index) => {
    const x = n <= 1 ? width / 2 : left + (index / (n - 1)) * (width - left - right);
    const y = item.commit.lane === 1 ? laneY[1] : laneY[0];
    xBySha.set(item.sha, x);
    yBySha.set(item.sha, y);
    return { sha: item.sha, commit: item.commit, col: index, x, y };
  });
  return { nodes, xBySha, yBySha };
}

function edgePath(x1: number, y1: number, x2: number, y2: number, r: number): string {
  if (Math.abs(y1 - y2) < 0.5) return `M ${x1 + r} ${y1} L ${x2 - r} ${y2}`;
  const dx = x2 - x1;
  return `M ${x1 + r} ${y1} C ${x1 + dx * 0.45} ${y1}, ${x2 - dx * 0.45} ${y2}, ${x2 - r} ${y2}`;
}

function nodeTone(commit: Commit): 'danger' | 'revert' | 'merge' | 'feature' | 'normal' {
  if (commit.tone === 'danger') return 'danger';
  if (commit.tone === 'revert') return 'revert';
  if (commit.parents.length > 1) return 'merge';
  if (commit.tone === 'feature') return 'feature';
  return 'normal';
}

/* -------------------------------------------------------------------------- */
/* 迷你拓扑：用于首页案例列表                                                   */
/* -------------------------------------------------------------------------- */

export function MiniGraph({ state }: { state: GitState }) {
  const layout = useMemo(() => computeLayout(state, 220, 16, 16, [58, 28]), [state]);
  const visible = useMemo(() => new Set(layout.nodes.map((n) => n.sha)), [layout]);
  if (layout.nodes.length === 0) return null;
  return (
    <svg className="mini-graph" viewBox="0 0 220 80" role="img" aria-label="案例初始提交拓扑示意">
      <title>案例初始提交拓扑</title>
      {layout.nodes.flatMap((node) =>
        node.commit.parents
          .filter((parent) => visible.has(parent))
          .map((parent, parentIndex) => {
            const px = layout.xBySha.get(parent) ?? 0;
            const py = layout.yBySha.get(parent) ?? 0;
            const isSecondParent = node.commit.parents.length > 1 && parentIndex > 0;
            return (
              <path
                key={`${node.sha}-${parent}`}
                d={edgePath(px, py, node.x, node.y, 5.5)}
                className={`mini-edge ${isSecondParent ? 'mini-edge-merge' : ''}`}
                fill="none"
              />
            );
          }),
      )}
      {layout.nodes.map((node) => (
        <g key={node.sha} className={`mini-node tone-${nodeTone(node.commit)}`}>
          <circle cx={node.x} cy={node.y} r={5.5} />
          {node.commit.parents.length > 1 && <circle cx={node.x} cy={node.y} r={1.7} className="mini-merge-core" />}
        </g>
      ))}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* 完整拓扑：事故现场左侧                                                     */
/* -------------------------------------------------------------------------- */

interface CommitGraphProps {
  state: GitState;
  solved?: boolean;
}

interface RefPill {
  text: string;
  kind: 'head' | 'local' | 'remote';
  x: number;
  y: number;
  width: number;
}

export function CommitGraph({ state, solved = false }: CommitGraphProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const layout = useMemo(() => computeLayout(state), [state]);
  const visible = useMemo(() => new Set(layout.nodes.map((n) => n.sha)), [layout]);

  const head = state.head.type === 'branch' ? state.refs[state.head.ref] : state.head.sha;
  const effectiveSha = selected && visible.has(selected) ? selected : visible.has(head) ? head : layout.nodes[layout.nodes.length - 1]?.sha;
  const selectedCommit = effectiveSha ? state.commits[effectiveSha] : undefined;

  const pills: RefPill[] = [];
  for (const node of layout.nodes) {
    const refs = decorationsFor(state, node.sha);
    const totalH = refs.length * 15 + Math.max(0, refs.length - 1) * 2;
    const startY = node.y - 10.5 - 9 - totalH;
    refs.forEach((text, index) => {
      const kind: RefPill['kind'] = text.startsWith('HEAD') ? 'head' : text.startsWith('origin/') ? 'remote' : 'local';
      const width = Math.round(text.length * 5.55 + 12);
      const rawX = node.x - width / 2;
      const x = Math.max(3, Math.min(VIEW_W - 3 - width, rawX));
      pills.push({ text, kind, x, y: startY + index * 17, width });
    });
  }

  const onKeyActivate = (event: KeyboardEvent<SVGGElement>, sha: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelected(sha);
    }
  };

  const changes = selectedCommit ? diffPaths(selectedCommit.parents[0] ? treeOf(state, selectedCommit.parents[0]) : {}, selectedCommit.tree) : [];

  return (
    <div className="commit-graph">
      <svg className="commit-graph-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="group" aria-label="提交拓扑图，可点击提交节点查看详情">
        <title>提交拓扑图</title>
        <desc>圆点代表提交，连接线代表父子关系。虚线表示合并提交的第二父提交。下方可查看所选提交的 SHA、说明与父提交。</desc>
        {layout.nodes.flatMap((node) =>
          node.commit.parents
            .filter((parent) => visible.has(parent))
            .map((parent, parentIndex) => {
              const px = layout.xBySha.get(parent) ?? 0;
              const py = layout.yBySha.get(parent) ?? 0;
              const isSecondParent = node.commit.parents.length > 1 && parentIndex > 0;
              return (
                <path
                  key={`${node.sha}-${parent}`}
                  d={edgePath(px, py, node.x, node.y, 10.5)}
                  className={`graph-edge ${isSecondParent ? 'graph-edge-merge' : ''}`}
                  fill="none"
                />
              );
            }),
        )}
        {pills.map((pill) => (
          <g key={`${pill.text}-${pill.x}-${pill.y}`} className={`ref-pill ref-pill-${pill.kind}`}>
            <rect x={pill.x} y={pill.y} width={pill.width} height={15} rx={3.5} />
            <text x={pill.x + pill.width / 2} y={pill.y + 7.8} textAnchor="middle" dominantBaseline="central">
              {pill.text}
            </text>
          </g>
        ))}
        {layout.nodes.map((node) => {
          const isSelected = node.sha === effectiveSha;
          const tone = nodeTone(node.commit);
          return (
            <g
              key={node.sha}
              className={`graph-node tone-${tone} ${isSelected ? 'is-selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`提交 ${node.sha}：${subjectOf(node.commit.message)}`}
              aria-pressed={isSelected}
              onClick={() => setSelected(node.sha)}
              onKeyDown={(event) => onKeyActivate(event, node.sha)}
            >
              <title>{`${node.sha} · ${subjectOf(node.commit.message)}`}</title>
              {isSelected && <circle cx={node.x} cy={node.y} r={16.5} className="graph-node-ring" />}
              <circle cx={node.x} cy={node.y} r={10.5} className="graph-node-body" />
              {node.commit.parents.length > 1 && <circle cx={node.x} cy={node.y} r={3} className="graph-node-core" />}
              {tone === 'danger' && (
                <text x={node.x} y={node.y + 0.5} textAnchor="middle" dominantBaseline="central" className="graph-node-mark">
                  !
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {selectedCommit && effectiveSha && (
        <div className="graph-detail" aria-live="polite">
          <div className="graph-detail-main">
            <span className="sha-tag">{effectiveSha}</span>
            <span className="graph-detail-subject">{subjectOf(selectedCommit.message)}</span>
            {solved && nodeTone(selectedCommit) === 'merge' && <span className="detail-badge">合并提交</span>}
          </div>
          <div className="graph-detail-meta">
            <span className="meta-label">父提交</span>
            {selectedCommit.parents.length === 0 ? (
              <span className="meta-empty">无（根提交）</span>
            ) : (
              selectedCommit.parents.map((parent) => (
                <button
                  key={parent}
                  type="button"
                  className="parent-chip"
                  onClick={() => setSelected(parent)}
                  disabled={!visible.has(parent)}
                >
                  {parent}
                </button>
              ))
            )}
            <span className="meta-divider" aria-hidden="true" />
            <span className="meta-label">变更</span>
            <span className="meta-files">
              {changes.length === 0
                ? '无文件差异'
                : changes.map((d) => (
                    <span key={d.path} className={`file-tag file-${d.kind}`}>
                      {d.path}
                    </span>
                  ))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
