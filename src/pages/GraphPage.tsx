import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraphLegend, KnowledgeGraph } from '../components/KnowledgeGraph';
import {
  ArrowRight,
  BookOpen,
  Compass,
  GraphIcon,
  MindMapIcon,
  RouteIcon,
  Target,
} from '../components/icons';
import {
  COMMAND_GROUPS,
  COMMANDS,
  EDGE_KINDS,
  GRAPH_EDGES,
  ORDERED_COMMANDS,
  TOTAL_PARAM_LEAVES,
  edgesOf,
  getCommand,
  getGroup,
  type CommandId,
  type EdgeKind,
} from '../data/commands';
import { ALL_CASES } from '../data/catalog';

const KIND_ORDER: EdgeKind[] = ['flow', 'branch', 'remote', 'undo', 'observe', 'contrast', 'danger'];

const DEFAULT_FOCUS: CommandId = 'commit';

/**
 * 知识图谱页：左侧画布选中命令节点，右侧解释它的定位与所有关系。
 */
export function GraphPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selected, setSelected] = useState<CommandId>(() => getCommand(searchParams.get('focus'))?.id ?? DEFAULT_FOCUS);

  useEffect(() => {
    const focused = getCommand(searchParams.get('focus'));
    if (focused) setSelected(focused.id);
  }, [searchParams]);

  const select = (id: CommandId) => {
    setSelected(id);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('focus', id);
        return next;
      },
      { replace: true },
    );
  };

  const doc = COMMANDS[selected];
  const group = getGroup(doc.group);
  const relations = useMemo(() => {
    return edgesOf(selected)
      .map((edge) => {
        const neighbor = edge.from === selected ? edge.to : edge.from;
        const direction = edge.from === selected ? 'out' : 'in';
        return { edge, neighbor, direction };
      })
      .sort((a, b) => KIND_ORDER.indexOf(a.edge.kind) - KIND_ORDER.indexOf(b.edge.kind));
  }, [selected]);

  const relatedCases = ALL_CASES.filter((item) => doc.cases?.includes(item.id));

  return (
    <div className="page graph-page">
      <header className="learn-head">
        <div>
          <p className="eyebrow">KNOWLEDGE GRAPH / 知识图谱</p>
          <h1>
            {ORDERED_COMMANDS.length} 个命令，{GRAPH_EDGES.length} 条关系，
            <br />
            连成一张<em>可以走通</em>的网。
          </h1>
          <p className="learn-lede">
            左边每个节点都是模拟器里真实可执行的 Git 命令，连线表示它们之间的工作流、对比或风险。点任意节点，
            右侧会告诉你它站在哪、和谁相连、下一步通常是什么。
          </p>
        </div>
        <div className="learn-head-side">
          <div className="head-stat">
            <b>{ORDERED_COMMANDS.length}</b>
            <span>核心命令</span>
          </div>
          <div className="head-stat">
            <b>{GRAPH_EDGES.length}</b>
            <span>关系连线</span>
          </div>
          <div className="head-stat">
            <b>{TOTAL_PARAM_LEAVES}</b>
            <span>参数节点</span>
          </div>
        </div>
      </header>

      <div className="kg-layout">
        <section className="kg-card panel" aria-labelledby="kg-title">
          <header className="panel-head">
            <h2 id="kg-title">
              <GraphIcon size={15} /> 命令关系图
            </h2>
            <span className="panel-meta">点击 / Enter 选中节点</span>
          </header>

          <KnowledgeGraph selected={selected} onSelect={select} />
          <GraphLegend />
          <p className="kg-hint">
            提示：选中节点后，相关连线与短标签会点亮；虚线表示观察或对比，朱红虚线是容易出事故的组合。画布较宽时可在卡片内左右滑动。
          </p>

          <div className="kg-index" aria-label="命令索引">
            <h3 className="kg-index-title">按分类找命令</h3>
            <div className="kg-index-grid">
              {COMMAND_GROUPS.map((item) => (
                <div key={item.id} className={`kg-index-col accent-${item.accent}`}>
                  <span className="kg-index-group">
                    <i aria-hidden="true" />
                    {item.label}
                  </span>
                  <div className="kg-index-pills">
                    {ORDERED_COMMANDS.filter((command) => command.group === item.id).map((command) => (
                      <button
                        key={command.id}
                        type="button"
                        className={`cmd-pill${command.id === selected ? ' is-active' : ''}`}
                        onClick={() => select(command.id)}
                        aria-pressed={command.id === selected}
                      >
                        {command.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <aside className={`dp-panel panel accent-${group.accent}`} aria-live="polite" aria-label="命令详情">
          <p className="dp-eyebrow">
            COMMAND · {group.label}
            <span className="dp-zone">{doc.zone}</span>
          </p>
          <h2 className="dp-name">{doc.name}</h2>
          <p className="dp-tagline">{doc.tagline}</p>
          <p className="dp-summary">{doc.summary}</p>

          <div className="dp-block">
            <h3>
              <Compass size={14} /> 在关系网里的位置
              <em>{relations.length} 条关系</em>
            </h3>
            <ul className="dp-relations">
              {relations.map(({ edge, neighbor, direction }) => {
                const neighborDoc = COMMANDS[neighbor];
                const kindMeta = EDGE_KINDS.find((item) => item.id === edge.kind);
                const arrow = kindMeta?.directed ? (direction === 'out' ? '→' : '←') : '—';
                return (
                  <li key={edge.id} className={`dp-relation kind-${edge.kind}`}>
                    <button
                      type="button"
                      className="dp-relation-link"
                      onClick={() => select(neighbor)}
                      title={`选中 ${neighborDoc.name}`}
                    >
                      <span className={`rel-mark kind-${edge.kind}`} aria-hidden="true">
                        {arrow}
                      </span>
                      <span className="dp-relation-body">
                        <span className="dp-relation-top">
                          <code>{neighborDoc.name}</code>
                          <i>{kindMeta?.label}</i>
                        </span>
                        <span className="dp-relation-label">{edge.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="dp-block">
            <h3>
              <BookOpen size={14} /> 参数速览
              <em>
                {doc.params.reduce((sum, item) => sum + item.leaves.length, 0)} 个参数节点
              </em>
            </h3>
            <ul className="dp-params">
              {doc.params.map((paramGroup) => (
                <li key={paramGroup.id}>
                  <span className="dp-param-group">{paramGroup.label}</span>
                  <span className="dp-param-syntax">
                    {paramGroup.leaves.slice(0, 3).map((leaf) => (
                      <code key={leaf.id}>{leaf.syntax}</code>
                    ))}
                    {paramGroup.leaves.length > 3 && <small>+{paramGroup.leaves.length - 3}</small>}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="dp-pitfall">
            <strong>容易踩的坑</strong>
            {doc.pitfall}
          </p>

          <div className="dp-actions">
            <Link to={`/mindmap?cmd=${doc.id}`} className="btn btn-primary btn-sm">
              <MindMapIcon size={15} /> 打开参数脑图
              <ArrowRight size={14} />
            </Link>
            {relatedCases.map((item) => (
              <Link key={item.id} to={`/cases/${item.id}`} className="btn btn-ghost btn-sm">
                <Target size={14} /> 去 {item.code} 练
              </Link>
            ))}
          </div>
        </aside>
      </div>

      <footer className="learn-footnav">
        <Link to="/" className="footnav-link">
          <RouteIcon size={16} />
          <span>
            <small>回到哪里</small>
            学习路线：按 6 站顺序学
          </span>
          <ArrowRight size={15} />
        </Link>
        <Link to="/mindmap" className="footnav-link">
          <MindMapIcon size={16} />
          <span>
            <small>下一步</small>
            参数脑图：看清同一命令的参数区别
          </span>
          <ArrowRight size={15} />
        </Link>
        <Link to="/tasks" className="footnav-link">
          <Target size={16} />
          <span>
            <small>去实战</small>
            场景任务：事故现场 · 四个篇章 12 案
          </span>
          <ArrowRight size={15} />
        </Link>
      </footer>
    </div>
  );
}
