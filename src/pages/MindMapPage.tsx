import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ParamMindMap, firstLeafId } from '../components/ParamMindMap';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  GraphIcon,
  MindMapIcon,
  RouteIcon,
  Target,
} from '../components/icons';
import {
  COMMAND_GROUPS,
  COMMANDS,
  ORDERED_COMMANDS,
  TOTAL_PARAM_LEAVES,
  getCommand,
  getGroup,
  type CommandDoc,
  type CommandId,
  type ParamGroup,
  type ParamLeaf,
} from '../data/commands';
import { ALL_CASES } from '../data/catalog';

/** 写入剪贴板：优先 Clipboard API，失败时退回 execCommand */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 继续尝试降级方案
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

interface CopyButtonProps {
  text: string;
  label?: string;
}

/** 复制按钮：复制成功后短暂显示「已复制」 */
function CopyButton({ text, label = '复制' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    const ok = await writeClipboard(text);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button type="button" className={`copy-btn${copied ? ' is-copied' : ''}`} onClick={onCopy} aria-label={`${label} ${text}`}>
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? '已复制' : label}
    </button>
  );
}

interface LeafLocation {
  group: ParamGroup;
  leaf: ParamLeaf;
}

/** 在命令文档中定位某个参数叶子及其所属分组 */
function locateLeaf(doc: CommandDoc, leafId: string): LeafLocation | null {
  for (const group of doc.params) {
    const leaf = group.leaves.find((item) => item.id === leafId);
    if (leaf) return { group, leaf };
  }
  return null;
}

interface WorkspaceProps {
  doc: CommandDoc;
}

/** 右侧工作区：命令简介 + 脑图画布 + 选中参数的详细说明 */
function MindMapWorkspace({ doc }: WorkspaceProps) {
  const [selectedLeafId, setSelectedLeafId] = useState<string>(() => firstLeafId(doc));
  const groupMeta = getGroup(doc.group);
  const located = useMemo(() => locateLeaf(doc, selectedLeafId), [doc, selectedLeafId]);

  if (!located) {
    return (
      <section className="panel mm-card">
        <p className="mm-empty">这个命令暂时还没有收录参数，先看看其它命令吧。</p>
      </section>
    );
  }

  const { group: paramGroup, leaf } = located;
  const relatedCases = ALL_CASES.filter((item) => doc.cases?.includes(item.id));
  const leafCount = doc.params.reduce((sum, item) => sum + item.leaves.length, 0);

  return (
    <>
      <section className={`mm-head-card panel accent-${groupMeta.accent}`} aria-labelledby="mm-command-title">
        <div className="mm-head-main">
          <p className="dp-eyebrow">
            COMMAND · {groupMeta.label}
            <span className="dp-zone">{doc.zone}</span>
          </p>
          <h2 id="mm-command-title" className="mm-command-name">
            {doc.name}
          </h2>
          <p className="mm-command-tagline">{doc.tagline}</p>
          <p className="mm-command-summary">{doc.summary}</p>
        </div>
        <div className="mm-head-side">
          <span className="mm-count">
            <b>{doc.params.length}</b> 组参数
          </span>
          <span className="mm-count">
            <b>{leafCount}</b> 个参数节点
          </span>
          <Link to={`/graph?focus=${doc.id}`} className="btn btn-ghost btn-sm">
            <GraphIcon size={14} /> 在图谱中查看
          </Link>
        </div>
      </section>

      <section className="panel mm-card" aria-labelledby="mm-map-title">
        <header className="panel-head">
          <h2 id="mm-map-title">
            <MindMapIcon size={15} /> 参数脑图
          </h2>
          <span className="panel-meta">点击分组收起 / 展开 · 点击参数看区别</span>
        </header>
        <p className="pm-mobile-hint">
          脑图较宽：左右滑动查看完整参数 <span aria-hidden="true">→</span>
        </p>
        <ParamMindMap doc={doc} selectedLeafId={selectedLeafId} onSelectLeaf={setSelectedLeafId} />
        <p className="mm-tip">
          画布较宽时可在卡片内左右滑动。每个叶子都写清两件事：<strong>与同组其它参数的区别</strong>，以及<strong>什么场景用</strong>。
        </p>
      </section>

      <section className={`mm-detail panel tone-${leaf.tone ?? 'normal'}`} aria-live="polite" aria-labelledby="mm-detail-title">
        <div className="mm-detail-head">
          <span className="mm-detail-crumb">
            {doc.name} <i>/</i> {paramGroup.label}
          </span>
          {(leaf.tone === 'danger' || leaf.tone === 'warn') && (
            <span className={`mm-tone-badge is-${leaf.tone}`}>
              <AlertTriangle size={12} /> {leaf.tone === 'danger' ? '高风险操作' : '需要留意'}
            </span>
          )}
        </div>

        <div className="mm-detail-title-row">
          <h3 id="mm-detail-title" className="mm-detail-syntax">
            <code>{leaf.syntax}</code>
          </h3>
          <CopyButton text={leaf.syntax} label="复制参数" />
          <span className="mm-detail-leaf-title">{leaf.title}</span>
        </div>

        <div className="mm-detail-grid">
          <div className="mm-detail-block">
            <h4>
              <BookOpen size={14} /> 和同组其它参数的区别
            </h4>
            <p>{leaf.distinction}</p>
          </div>
          <div className="mm-detail-block">
            <h4>
              <Compass size={14} /> 什么场景用
            </h4>
            <p>{leaf.scenario}</p>
          </div>
        </div>

        {leaf.example && (
          <div className="mm-example">
            <span className="mm-example-label">示例</span>
            <code>{leaf.example}</code>
            <CopyButton text={leaf.example} label="复制命令" />
          </div>
        )}

        {leaf.caution && (
          <p className="mm-caution">
            <AlertTriangle size={15} />
            <span>{leaf.caution}</span>
          </p>
        )}

        <div className="mm-siblings">
          <span className="mm-siblings-label">同组其它参数</span>
          <div className="mm-siblings-list">
            {paramGroup.leaves.map((sibling) => (
              <button
                key={sibling.id}
                type="button"
                className={`mm-sibling${sibling.id === leaf.id ? ' is-active' : ''} tone-${sibling.tone ?? 'normal'}`}
                onClick={() => setSelectedLeafId(sibling.id)}
                aria-pressed={sibling.id === leaf.id}
              >
                {sibling.syntax}
              </button>
            ))}
          </div>
        </div>

        <div className="mm-detail-foot">
          <span className="mm-foot-note">当前命令：{doc.name}</span>
          <Link to={`/graph?focus=${doc.id}`} className="btn btn-ghost btn-sm">
            <GraphIcon size={14} /> 看它在图谱里的关系
          </Link>
          {relatedCases.map((item) => (
            <Link key={item.id} to={`/cases/${item.id}`} className="btn btn-primary btn-sm">
              <Target size={14} /> 去 {item.code} 现场练
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

/**
 * 参数脑图页：左侧命令列表（可筛选），右侧显示所选命令的参数树与参数详情。
 */
export function MindMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const doc = getCommand(searchParams.get('cmd')) ?? COMMANDS.commit;
  const [filter, setFilter] = useState('');

  const keyword = filter.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!keyword) return ORDERED_COMMANDS;
    return ORDERED_COMMANDS.filter((item) => {
      const group = getGroup(item.group);
      const haystack = `${item.name} ${item.tagline} ${item.summary} ${group.label} ${item.params
        .flatMap((param) => param.leaves.map((leaf) => `${leaf.syntax} ${leaf.title}`))
        .join(' ')}`.toLowerCase();
      return haystack.includes(keyword);
    });
  }, [keyword]);

  const selectCommand = (id: CommandId) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('cmd', id);
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className="page mm-page">
      <header className="learn-head">
        <div>
          <p className="eyebrow">PARAMETER MIND MAP / 参数脑图</p>
          <h1>
            同一个命令，<em>参数差在哪</em>、什么时候用哪个。
          </h1>
          <p className="learn-lede">
            左侧选一个命令，中间按「参数维度 → 具体参数」展开成脑图。点开任意参数，会写清它与同组其它参数的区别、
            适用场景、示例命令和风险边界——背不下来没关系，先学会查和比较。
          </p>
        </div>
        <div className="learn-head-side">
          <div className="head-stat">
            <b>{ORDERED_COMMANDS.length}</b>
            <span>命令脑图</span>
          </div>
          <div className="head-stat">
            <b>{TOTAL_PARAM_LEAVES}</b>
            <span>参数节点</span>
          </div>
          <div className="head-stat">
            <b>{COMMAND_GROUPS.length}</b>
            <span>学习分类</span>
          </div>
        </div>
      </header>

      <div className="mm-layout">
        <aside className="mm-side panel" aria-label="选择命令">
          <header className="panel-head">
            <h2>
              <BookOpen size={15} /> 命令列表
            </h2>
            <span className="panel-meta">
              {filtered.length} / {ORDERED_COMMANDS.length}
            </span>
          </header>
          <label className="mm-search">
            <span className="sr-only">筛选命令</span>
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="筛选命令或参数，如 reset / --hard"
              autoComplete="off"
            />
          </label>

          <div className="mm-list">
            {COMMAND_GROUPS.map((group) => {
              const items = filtered.filter((item) => item.group === group.id);
              if (items.length === 0) return null;
              return (
                <div key={group.id} className={`mm-group accent-${group.accent}`}>
                  <p className="mm-group-head">
                    <i aria-hidden="true" />
                    {group.label}
                    <em>{group.hint}</em>
                  </p>
                  <div className="mm-group-items">
                    {items.map((item) => {
                      const active = item.id === doc.id;
                      const count = item.params.reduce((sum, param) => sum + param.leaves.length, 0);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`mm-cmd${active ? ' is-active' : ''}`}
                          aria-current={active ? 'true' : undefined}
                          onClick={() => selectCommand(item.id)}
                        >
                          <span className="mm-cmd-row">
                            <code>{item.name}</code>
                            <small>{count}</small>
                          </span>
                          <span className="mm-cmd-tagline">{item.tagline}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <p className="mm-empty">
                没有匹配「{filter}」的命令或参数。试试 <button type="button" className="link-btn" onClick={() => setFilter('')}>清空筛选</button>。
              </p>
            )}
          </div>
        </aside>

        <div className="mm-main">
          <MindMapWorkspace key={doc.id} doc={doc} />
        </div>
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
        <Link to="/graph" className="footnav-link">
          <GraphIcon size={16} />
          <span>
            <small>看关系</small>
            知识图谱：命令之间怎么连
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
