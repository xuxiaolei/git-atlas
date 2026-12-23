import { useId, useMemo } from 'react';
import {
  COMMAND_IDS,
  COMMANDS,
  EDGE_KINDS,
  GRAPH_EDGES,
  GRAPH_POSITIONS,
  GRAPH_VIEW,
  getGroup,
  neighborsOf,
  type CommandId,
  type EdgeKind,
  type GraphEdge,
} from '../data/commands';

interface KnowledgeGraphProps {
  /** 当前选中的命令 */
  selected: CommandId;
  /** 选中另一个命令 */
  onSelect: (id: CommandId) => void;
}

const HALF_W = 56;
const HALF_H = 21;
const ARROW_EXTRA = 5;

interface Point {
  x: number;
  y: number;
}

const EDGE_COLORS: Record<EdgeKind, string> = {
  flow: '#1c7a65',
  branch: '#44558a',
  remote: '#2b5580',
  undo: '#92561c',
  observe: '#7b867f',
  contrast: '#6a766f',
  danger: '#a13625',
};

/**
 * 从节点中心朝目标方向出发，计算矩形边框上的截点。
 * @param center 节点中心
 * @param toward 目标点（决定方向）
 * @param extra 在边框外额外留出的间距
 * @returns 连线端点坐标
 */
function borderPoint(center: Point, toward: Point, extra: number): Point {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const sx = Math.abs(ux) > 1e-6 ? HALF_W / Math.abs(ux) : Number.POSITIVE_INFINITY;
  const sy = Math.abs(uy) > 1e-6 ? HALF_H / Math.abs(uy) : Number.POSITIVE_INFINITY;
  const dist = Math.min(sx, sy) + extra;
  return { x: center.x + ux * dist, y: center.y + uy * dist };
}

interface EdgeGeometry {
  d: string;
  labelX: number;
  labelY: number;
}

const LABEL_HALF_H = 10;

/**
 * 判断标签中心放在 (x, y) 时是否与任意命令节点重叠。
 * @param x 标签中心 x
 * @param y 标签中心 y
 * @param halfW 标签半宽
 * @returns 是否与节点胶囊相交
 */
function labelHitsNode(x: number, y: number, halfW: number): boolean {
  for (const id of COMMAND_IDS) {
    const pos = GRAPH_POSITIONS[id];
    if (Math.abs(x - pos.x) < halfW + HALF_W + 2 && Math.abs(y - pos.y) < LABEL_HALF_H + HALF_H + 2) {
      return true;
    }
  }
  return false;
}

/**
 * 为标签挑选一个不压住节点、且不超出画布的位置。
 * 沿法线方向由近到远尝试，再试另一侧。
 * @param mx 连线中点 x
 * @param my 连线中点 y
 * @param nx 法线方向 x（已按偏好翻转到「上方 / 右侧」）
 * @param ny 法线方向 y
 * @param halfW 标签半宽
 * @returns 标签中心坐标
 */
function pickLabelPosition(mx: number, my: number, nx: number, ny: number, halfW: number): { x: number; y: number } {
  const offsets = [16, 28, 40, 52, 64];
  for (const sign of [1, -1]) {
    for (const offset of offsets) {
      const x = mx + nx * sign * offset;
      const y = my + ny * sign * offset;
      if (x - halfW < 8 || x + halfW > GRAPH_VIEW.width - 8) continue;
      if (y - LABEL_HALF_H < 6 || y + LABEL_HALF_H > GRAPH_VIEW.height - 6) continue;
      if (!labelHitsNode(x, y, halfW)) return { x, y };
    }
  }
  return { x: mx + nx * 16, y: my + ny * 16 };
}

/**
 * 为一条关系边计算 SVG path 与标签锚点。
 * @param edge 关系边
 * @param directed 是否带箭头
 * @param labelWidth 标签宽度（用于避让节点）
 * @returns 路径与标签位置
 */
function edgeGeometry(edge: GraphEdge, directed: boolean, labelWidth: number): EdgeGeometry {
  const rawFrom = GRAPH_POSITIONS[edge.from];
  const rawTo = GRAPH_POSITIONS[edge.to];

  if (edge.route === 'bow') {
    // 向右绕行的弧线：从 remote 右缘绕到 fetch 右缘
    const start = { x: rawFrom.x + HALF_W + 2, y: rawFrom.y };
    const end = { x: rawTo.x + HALF_W + 2, y: rawTo.y };
    const control = { x: GRAPH_VIEW.width - 28, y: (start.y + end.y) / 2 };
    return {
      d: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`,
      labelX: 0,
      labelY: 0,
    };
  }

  if (edge.route === 'elbow') {
    // reset → push 高风险连线：先向右绕过 reset 行，再从 switch 与 merge 之间的空隙上行
    return {
      d: 'M 636 590 C 725 590 845 572 862 522 C 870 498 866 470 866 442 L 866 300 C 866 274 896 262 972 262',
      labelX: 866,
      labelY: 350,
    };
  }

  const extraFrom = directed ? 2 : 3;
  const extraTo = directed ? ARROW_EXTRA : 3;
  const from: Point = { x: rawFrom.x, y: rawFrom.y };
  const to: Point = { x: rawTo.x, y: rawTo.y };
  const p0 = borderPoint(from, to, extraFrom);
  const p3 = borderPoint(to, from, extraTo);
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const sameY = Math.abs(p0.y - p3.y) < 1;
  const sameX = Math.abs(p0.x - p3.x) < 1;

  if (sameY || sameX) {
    const mx = (p0.x + p3.x) / 2;
    const my = (p0.y + p3.y) / 2;
    // 水平边优先把标签放上方，垂直边优先放右侧
    const nx = sameX ? 1 : 0;
    const ny = sameX ? 0 : -1;
    const pos = pickLabelPosition(mx, my, nx, ny, labelWidth / 2);
    return { d: `M ${p0.x} ${p0.y} L ${p3.x} ${p3.y}`, labelX: pos.x, labelY: pos.y };
  }

  let c1: Point;
  let c2: Point;
  if (Math.abs(dx) >= Math.abs(dy)) {
    c1 = { x: p0.x + dx * 0.45, y: p0.y };
    c2 = { x: p3.x - dx * 0.45, y: p3.y };
  } else {
    c1 = { x: p0.x, y: p0.y + dy * 0.45 };
    c2 = { x: p3.x, y: p3.y - dy * 0.45 };
  }
  const midX = 0.125 * p0.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p3.x;
  const midY = 0.125 * p0.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p3.y;
  // 曲线中点处的切线方向：0.25*p0 + 0.75*c1 指向 0.75*c2 + 0.25*p3 的差分
  const tx = (0.75 * c2.x + 0.25 * p3.x - (0.25 * p0.x + 0.75 * c1.x));
  const ty = (0.75 * c2.y + 0.25 * p3.y - (0.25 * p0.y + 0.75 * c1.y));
  const tlen = Math.hypot(tx, ty) || 1;
  let nx = -ty / tlen;
  let ny = tx / tlen;
  // 水平走向优先上方（ny < 0），垂直走向优先右侧（nx > 0）
  if (Math.abs(tx) >= Math.abs(ty)) {
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
  } else if (nx < 0) {
    nx = -nx;
    ny = -ny;
  }
  const pos = pickLabelPosition(midX, midY, nx, ny, labelWidth / 2);
  return {
    d: `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p3.x} ${p3.y}`,
    labelX: pos.x,
    labelY: pos.y,
  };
}

/**
 * 知识图谱：15 个 Git 命令作为节点，主流程 / 分支 / 远程 / 撤销 / 观察等关系作为连线。
 * 选中节点后高亮相关关系，并显示短标签；完整说明在页面右侧详情面板中。
 */
export function KnowledgeGraph({ selected, onSelect }: KnowledgeGraphProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const neighbors = useMemo(() => neighborsOf(selected), [selected]);

  const edgeViews = useMemo(() => {
    return GRAPH_EDGES.map((edge) => {
      const meta = EDGE_KINDS.find((kind) => kind.id === edge.kind);
      const directed = meta?.directed ?? false;
      const active = edge.from === selected || edge.to === selected;
      const labelWidth = edge.short.length * 11.5 + 16;
      return {
        edge,
        directed,
        active,
        geometry: edgeGeometry(edge, directed, labelWidth),
        // 未选中的边统一淡化
        dim: !active,
      };
    }).sort((a, b) => Number(a.active) - Number(b.active));
  }, [selected]);

  const directedKinds: EdgeKind[] = ['flow', 'branch', 'remote', 'undo', 'danger'];

  return (
    <div className="kg-wrap">
      <div className="kg-scroll">
        <svg
          className="kg-svg"
          viewBox={`0 0 ${GRAPH_VIEW.width} ${GRAPH_VIEW.height}`}
          role="group"
          aria-label="Git 命令知识图谱：点击命令节点查看它的关系与说明"
        >
          <defs>
            {directedKinds.map((kind) => (
              <marker
                key={kind}
                id={`${uid}-arrow-${kind}`}
                viewBox="0 0 10 10"
                refX="8.6"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path
                  d="M1.4 1.6 8.4 5 1.4 8.4"
                  fill="none"
                  stroke={EDGE_COLORS[kind]}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            ))}
          </defs>

          {/* 背景网格 */}
          <g className="kg-grid" aria-hidden="true">
            {Array.from({ length: 11 }, (_, i) => (
              <line key={`v${i}`} x1={i * 110 + 20} y1="24" x2={i * 110 + 20} y2={GRAPH_VIEW.height - 24} />
            ))}
            {Array.from({ length: 6 }, (_, i) => (
              <line key={`h${i}`} x1="24" y1={i * 110 + 55} x2={GRAPH_VIEW.width - 24} y2={i * 110 + 55} />
            ))}
          </g>

          {/* 关系边 */}
          <g className="kg-edges">
            {edgeViews.map(({ edge, directed, active, dim, geometry }) => (
              <path
                key={edge.id}
                d={geometry.d}
                className={`kg-edge kind-${edge.kind}${active ? ' is-active' : ''}${dim ? ' is-dim' : ''}`}
                markerEnd={directed ? `url(#${uid}-arrow-${edge.kind})` : undefined}
                fill="none"
              />
            ))}
          </g>

          {/* 选中边上的短标签 */}
          <g className="kg-edge-labels" aria-hidden="true">
            {edgeViews.map(({ edge, active, geometry }) => {
              if (!active || edge.route === 'bow') return null;
              const width = edge.short.length * 11.5 + 16;
              const x = Math.min(Math.max(geometry.labelX, width / 2 + 8), GRAPH_VIEW.width - width / 2 - 8);
              const y = Math.min(Math.max(geometry.labelY, 16), GRAPH_VIEW.height - 16);
              return (
                <g key={edge.id} className={`kg-edge-label kind-${edge.kind}`} transform={`translate(${x} ${y})`}>
                  <rect x={-width / 2} y={-10} width={width} height={20} rx={10} />
                  <text textAnchor="middle" dominantBaseline="central" y={0.5}>
                    {edge.short}
                  </text>
                </g>
              );
            })}
          </g>

          {/* 命令节点 */}
          <g className="kg-nodes">
            {Object.values(COMMANDS).map((doc) => {
              const pos = GRAPH_POSITIONS[doc.id];
              const group = getGroup(doc.group);
              const isSelected = doc.id === selected;
              const isNeighbor = neighbors.has(doc.id);
              const dim = !isSelected && !isNeighbor;
              return (
                <g
                  key={doc.id}
                  className={`kg-node group-${group.accent}${isSelected ? ' is-selected' : ''}${
                    isNeighbor ? ' is-neighbor' : ''
                  }${dim ? ' is-dim' : ''}`}
                  transform={`translate(${pos.x} ${pos.y})`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${doc.name}：${doc.tagline}`}
                  onClick={() => onSelect(doc.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(doc.id);
                    }
                  }}
                >
                  <title>{`${doc.name} — ${doc.tagline}`}</title>
                  <rect className="kg-node-rect" x={-HALF_W} y={-HALF_H} width={HALF_W * 2} height={HALF_H * 2} rx={HALF_H} />
                  <circle className="kg-node-dot" cx={-HALF_W + 12} cy={0} r={2.8} />
                  <text className="kg-node-text" textAnchor="middle" dominantBaseline="central" x={7} y={0.5}>
                    {doc.name}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}

/** 图谱图例：边类型 + 命令分类，文字与画布样式保持一致 */
export function GraphLegend() {
  return (
    <div className="kg-legend" aria-label="图谱图例">
      <div className="kg-legend-row">
        {EDGE_KINDS.map((kind) => (
          <span key={kind.id} className="kg-legend-item" title={kind.desc}>
            <i className={`legend-edge kind-${kind.id}${kind.directed ? ' is-directed' : ''}`} aria-hidden="true" />
            {kind.label}
          </span>
        ))}
      </div>
      <div className="kg-legend-row is-groups">
        {(['teal', 'blue', 'indigo', 'amber', 'ink'] as const).map((accent, index) => (
          <span key={accent} className="kg-legend-item">
            <i className={`legend-node group-${accent}`} aria-hidden="true" />
            {['起步与提交', '观察与诊断', '分支与合并', '撤销与找回', '远程协作'][index]}
          </span>
        ))}
      </div>
    </div>
  );
}
