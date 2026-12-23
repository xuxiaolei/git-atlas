import { useEffect, useMemo, useRef, useState } from 'react';
import type { CommandDoc, ParamGroup } from '../data/commands';
import { getGroup } from '../data/commands';
import { ChevronDown, ChevronRight } from './icons';

interface ParamMindMapProps {
  doc: CommandDoc;
  selectedLeafId: string;
  onSelectLeaf: (leafId: string) => void;
}

/* 画布尺寸常量（px，与布局函数保持一致） */
const CANVAS_W = 800;
const ROOT = { x: 0, w: 176, h: 74 };
const GROUP = { x: 214, w: 196, h: 54 };
const LEAF = { x: 458, w: 334, h: 46 };
const LEAF_GAP = 8;
const GROUP_GAP = 22;

interface LeafLayout {
  id: string;
  y: number;
}

interface GroupLayout {
  group: ParamGroup;
  expanded: boolean;
  /** 分组节点顶部 y */
  y: number;
  /** 分组节点中心 y */
  cy: number;
  leaves: LeafLayout[];
}

function layout(doc: CommandDoc, expandedMap: Record<string, boolean>): { groups: GroupLayout[]; height: number } {
  let cursor = 0;
  const groups: GroupLayout[] = doc.params.map((group) => {
    const expanded = expandedMap[group.id] ?? true;
    const leafCount = expanded ? group.leaves.length : 0;
    const blockHeight = Math.max(leafCount * (LEAF.h + LEAF_GAP) - LEAF_GAP, GROUP.h);
    const y = cursor + (blockHeight - GROUP.h) / 2;
    const leaves: LeafLayout[] = expanded
      ? group.leaves.map((leaf, index) => ({ id: leaf.id, y: cursor + index * (LEAF.h + LEAF_GAP) }))
      : [];
    cursor += blockHeight + GROUP_GAP;
    return { group, expanded, y, cy: y + GROUP.h / 2, leaves };
  });
  return { groups, height: Math.max(cursor - GROUP_GAP, 110) };
}

/**
 * 参数脑图：根节点为命令，第二层是参数维度（可收起 / 展开），第三层是具体参数。
 * 用 HTML 节点 + SVG 连线混合渲染，保证文字清晰可读、节点可键盘操作。
 */
export function ParamMindMap({ doc, selectedLeafId, onSelectLeaf }: ParamMindMapProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const expandedMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const group of doc.params) map[group.id] = !collapsed[group.id];
    return map;
  }, [collapsed, doc.params]);

  const { groups, height } = useMemo(() => layout(doc, expandedMap), [doc, expandedMap]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);

  /* 首次进入保留根节点视野；之后选中的参数若超出可视区域（窄屏或长脑图），再横向滚动过去 */
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const scroller = scrollRef.current;
    if (!scroller) return;
    const leaf = scroller.querySelector<HTMLElement>(`[data-leaf-id="${selectedLeafId}"]`);
    if (!leaf) return;
    const leafLeft = leaf.offsetLeft;
    const leafRight = leafLeft + leaf.offsetWidth;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (leafLeft < viewLeft + 12) {
      scroller.scrollTo({ left: Math.max(0, leafLeft - 16), behavior: 'smooth' });
    } else if (leafRight > viewRight - 12) {
      scroller.scrollTo({ left: leafRight - scroller.clientWidth + 16, behavior: 'smooth' });
    }
  }, [selectedLeafId, doc.id]);

  const rootY = (height - ROOT.h) / 2;
  const rootCy = height / 2;
  const groupMeta = getGroup(doc.group);

  const toggleGroup = (groupId: string) => {
    setCollapsed((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  return (
    <div className="pm-scroll" ref={scrollRef}>
      <div className="pm-canvas" style={{ width: CANVAS_W, height }}>
        <svg className="pm-edges" width={CANVAS_W} height={height} aria-hidden="true">
          {groups.map((item) => {
            const gx1 = ROOT.x + ROOT.w;
            const gx2 = GROUP.x;
            const groupActive = item.leaves.some((leaf) => leaf.id === selectedLeafId);
            const rootPath = `M ${gx1} ${rootCy} C ${gx1 + 20} ${rootCy} ${gx2 - 20} ${item.cy} ${gx2} ${item.cy}`;
            return (
              <g key={item.group.id}>
                <path className={`pm-edge${groupActive ? ' is-active' : ''}`} d={rootPath} fill="none" />
                {item.leaves.map((leaf) => {
                  const lx1 = GROUP.x + GROUP.w;
                  const lx2 = LEAF.x;
                  const lcy = leaf.y + LEAF.h / 2;
                  const leafPath = `M ${lx1} ${item.cy} C ${lx1 + 22} ${item.cy} ${lx2 - 22} ${lcy} ${lx2} ${lcy}`;
                  return (
                    <path
                      key={leaf.id}
                      className={`pm-edge pm-edge-leaf${leaf.id === selectedLeafId ? ' is-active' : ''}`}
                      d={leafPath}
                      fill="none"
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>

        {/* 根节点 */}
        <div
          className={`pm-root accent-${groupMeta.accent}`}
          style={{ left: ROOT.x, top: rootY, width: ROOT.w, height: ROOT.h }}
        >
          <span className="pm-root-kicker">PARAM MAP</span>
          <strong className="pm-root-name">{doc.name}</strong>
          <span className="pm-root-group">{groupMeta.label}</span>
        </div>

        {/* 参数分组 + 叶子 */}
        {groups.map((item) => (
          <div key={item.group.id}>
            <button
              type="button"
              className={`pm-group accent-${groupMeta.accent}${item.expanded ? ' is-open' : ''}`}
              style={{ left: GROUP.x, top: item.y, width: GROUP.w, height: GROUP.h }}
              aria-expanded={item.expanded}
              onClick={() => toggleGroup(item.group.id)}
              title={item.group.hint}
            >
              <span className="pm-group-copy">
                <span className="pm-group-label">{item.group.label}</span>
                <span className="pm-group-meta">
                  {item.group.leaves.length} 个参数 · {item.expanded ? '收起' : '展开'}
                </span>
              </span>
              <span className="pm-group-chevron" aria-hidden="true">
                {item.expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            </button>

            {item.leaves.map((leafLayout) => {
              const leaf = item.group.leaves.find((candidate) => candidate.id === leafLayout.id);
              if (!leaf) return null;
              const selected = leaf.id === selectedLeafId;
              return (
                <button
                  key={leaf.id}
                  type="button"
                  className={`pm-leaf tone-${leaf.tone ?? 'normal'}${selected ? ' is-selected' : ''}`}
                  style={{ left: LEAF.x, top: leafLayout.y, width: LEAF.w, height: LEAF.h }}
                  data-leaf-id={leaf.id}
                  aria-pressed={selected}
                  onClick={() => onSelectLeaf(leaf.id)}
                >
                  <span className="pm-leaf-dot" aria-hidden="true" />
                  <span className="pm-leaf-copy">
                    <code className="pm-leaf-syntax">{leaf.syntax}</code>
                    <span className="pm-leaf-title">{leaf.title}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 取某个命令在脑图里的第一个参数叶子 id（用于默认选中） */
export function firstLeafId(doc: CommandDoc): string {
  return doc.params[0]?.leaves[0]?.id ?? '';
}
