import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  GraphIcon,
  Lightbulb,
  MindMapIcon,
  RouteIcon,
  Shield,
  Target,
  Terminal as TerminalIcon,
} from '../components/icons';
import { COMMANDS, GRAPH_EDGES, ORDERED_COMMANDS, TOTAL_PARAM_LEAVES } from '../data/commands';
import { LEARNING_STAGES } from '../data/curriculum';
import { ALL_CASES, SCENARIO_MODULES, casesOfModule } from '../data/catalog';
import type { LearningState, ProgressState } from '../lib/storage';

interface HomePageProps {
  progress: ProgressState;
  learning: LearningState;
  /** 切换某站的「已学」状态 */
  onToggleLearned: (stageId: string) => void;
}

const TOOLS = [
  {
    id: 'graph',
    to: '/graph',
    icon: GraphIcon,
    step: 'TOOL 01',
    verb: '看关系',
    title: '知识图谱',
    desc: '把 15 个命令连成一张交通图：主流程、分支合并、远程同步、撤销恢复、观察诊断和危险组合一眼看清。',
    points: ['7 类关系连线，选中节点自动高亮', '右侧列出每条关系的方向与说明', '详情面板直连参数脑图与事故案例'],
    cta: '打开知识图谱',
  },
  {
    id: 'mindmap',
    to: '/mindmap',
    icon: MindMapIcon,
    step: 'TOOL 02',
    verb: '查参数',
    title: '参数脑图',
    desc: '同一个命令，不同参数差在哪、什么时候用哪个：按「参数维度 → 具体参数」展开成可折叠的脑图。',
    points: [`${ORDERED_COMMANDS.length} 个命令、${TOTAL_PARAM_LEAVES} 个参数节点`, '每个参数写清与同组参数的区别和适用场景', '可筛选命令，示例命令一键复制'],
    cta: '打开参数脑图',
  },
  {
    id: 'tasks',
    to: '/tasks',
    icon: Target,
    step: 'TOOL 03',
    verb: '去实战',
    title: '场景任务',
    desc: '把命令放进有约束、有后果的仓库现场。事故现场分合并、回滚、重置、强制推送四个篇章，共 12 起事故案例，是整套路线的实战终点。',
    points: ['四篇章 12 案：合并 M1–M3 / 回滚 R1–R3 / 重置 S1–S3 / 强制推送 F1–F3', '四步过关：读现场 → 做判断 → 终端修复 → 复盘', '按「目标达成 / 零越界 / 干净解法 / 判断准确」验收'],
    cta: '查看场景任务',
  },
] as const;

/**
 * 首页 = 学习路线：先给路线图，再按 6 站引导学习 Git 基础与核心命令，
 * 每一站都链接到知识图谱、参数脑图与场景任务；事故现场作为场景任务的一部分。
 */
export function HomePage({ progress, learning, onToggleLearned }: HomePageProps) {
  const learnedSet = useMemo(() => new Set(learning.learned), [learning.learned]);
  const learnedCount = LEARNING_STAGES.filter((stage) => learnedSet.has(stage.id)).length;
  const completedCases = ALL_CASES.filter((item) => progress.cases[item.id]?.completed).length;
  const progressRatio = LEARNING_STAGES.length ? learnedCount / LEARNING_STAGES.length : 0;

  return (
    <div className="page home">
      {/* ---------------------------------------------------------------- */}
      {/* Hero：学习路线主张 + 路线图卡片                                    */}
      {/* ---------------------------------------------------------------- */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">GIT COMMAND LEARNING PATH / Git 命令学习路线</p>
          <h1 id="hero-title">
            先把 Git 命令学明白，
            <br />
            再去<em>事故现场</em>。
          </h1>
          <p className="hero-lede">
            这是一张可以边学边练的 Git 学习地图：从四个区域的心智模型开始，沿 6 站路线学完 add / commit / merge / reset / revert /
            push 等 15 个核心命令；每一站都连到<strong>知识图谱</strong>与<strong>参数脑图</strong>，最后到
            <strong>场景任务</strong>里把命令真正用出来。
          </p>
          <div className="hero-actions">
            <a href="#path" className="btn btn-primary btn-lg">
              开始学习路线
              <ArrowRight size={17} />
            </a>
            <Link to="/graph" className="btn btn-ghost btn-lg">
              <GraphIcon size={17} /> 打开知识图谱
            </Link>
            <Link to="/mindmap" className="btn btn-ghost btn-lg">
              <MindMapIcon size={17} /> 参数脑图
            </Link>
          </div>
          <div className="hero-meta">
            <span>
              <BookOpen size={14} /> {LEARNING_STAGES.length} 站学习路线
            </span>
            <span>
              <GraphIcon size={14} /> {ORDERED_COMMANDS.length} 个命令 · {GRAPH_EDGES.length} 条关系
            </span>
            <span>
              <Shield size={14} /> 纯浏览器模拟，不碰真实仓库
            </span>
          </div>
        </div>

        <aside className="hero-map" aria-label="学习路线图：六站学习进度">
          <div className="hero-map-head">
            <span>学习路线图 / LEARNING ROUTE</span>
            <span>
              {learnedCount} / {LEARNING_STAGES.length} LEARNED
            </span>
          </div>
          <div className="hero-route-meta">
            <span>从心智模型出发</span>
            <i aria-hidden="true" />
            <span>终点：事故现场</span>
          </div>
          <ol className="hero-route">
            {LEARNING_STAGES.map((stage, index) => {
              const learned = learnedSet.has(stage.id);
              return (
                <li key={stage.id}>
                  <a href={`#stage-${stage.id}`} className={`hr-row accent-${stage.accent}${learned ? ' is-learned' : ''}`}>
                    <span className="hr-dot" aria-hidden="true">
                      {learned ? <Check size={11} /> : String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="hr-body">
                      <span className="hr-title">{stage.title.split('：')[0]}</span>
                      <span className="hr-cmds">
                        {stage.commands.map((id) => COMMANDS[id].name.replace('git ', '')).join(' · ')}
                      </span>
                    </span>
                    <span className="hr-chip">{learned ? '已学' : stage.duration}</span>
                  </a>
                </li>
              );
            })}
          </ol>
        </aside>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 内容规模                                                          */}
      {/* ---------------------------------------------------------------- */}
      <section className="stats" aria-label="学习内容规模">
        <div className="stat">
          <b className="stat-num">
            {LEARNING_STAGES.length}
            <em>站</em>
          </b>
          <span>学习路线：从心智模型、核心命令到场景任务</span>
        </div>
        <div className="stat">
          <b className="stat-num">
            {ORDERED_COMMANDS.length}
            <em>个</em>
          </b>
          <span>核心命令，全部可在模拟终端里执行</span>
        </div>
        <div className="stat">
          <b className="stat-num">
            {TOTAL_PARAM_LEAVES}
            <em>个</em>
          </b>
          <span>参数节点，逐个写清区别与适用场景</span>
        </div>
        <div className="stat">
          <b className="stat-num">
            {GRAPH_EDGES.length}
            <em>条</em>
          </b>
          <span>知识图谱关系，覆盖 7 类连线</span>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 三个工具入口                                                      */}
      {/* ---------------------------------------------------------------- */}
      <section id="tools" aria-labelledby="tools-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">三个学习工具 / HOW THE SITE WORKS</p>
            <h2 id="tools-title">看关系、查参数、去实战</h2>
          </div>
          <p>学习路线负责顺序，这三个模块负责深度。学到任何一站卡住了，就跳过去查：先在图谱看它和谁相连，再在脑图看参数区别，最后去场景里练。</p>
        </div>
        <div className="tool-grid">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link key={tool.id} to={tool.to} className="tool-card">
                <div className="tool-top">
                  <span className="tool-icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="tool-step">
                    {tool.step} · {tool.verb}
                  </span>
                </div>
                <h3>{tool.title}</h3>
                <p className="tool-desc">{tool.desc}</p>
                <ul className="tool-points">
                  {tool.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <span className="tool-cta">
                  {tool.cta} <ArrowRight size={15} />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 学习路线                                                          */}
      {/* ---------------------------------------------------------------- */}
      <section id="path" aria-labelledby="path-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">学习路线 / LEARNING PATH</p>
            <h2 id="path-title">{LEARNING_STAGES.length} 站，从心智模型走到事故现场</h2>
          </div>
          <p>每一站给出必须掌握的知识点、关键命令与自测问题。学完一站就标记「已学」，进度只保存在你的浏览器里。</p>
        </div>

        <div className="path-progress" aria-label="学习路线完成度">
          <div className="path-progress-copy">
            <RouteIcon size={16} />
            <span>
              已学 <b>{learnedCount}</b> / {LEARNING_STAGES.length} 站
            </span>
            <em>{learnedCount === 0 ? '从第 1 站开始吧' : learnedCount === LEARNING_STAGES.length ? '路线全部学完，去场景任务检验一下' : '继续保持，下一站就在下面'}</em>
          </div>
          <div
            className="meter"
            role="progressbar"
            aria-label="学习路线完成度"
            aria-valuemin={0}
            aria-valuemax={LEARNING_STAGES.length}
            aria-valuenow={learnedCount}
          >
            <span style={{ transform: `scaleX(${progressRatio})` }} />
          </div>
        </div>

        <div className="stage-list">
          {LEARNING_STAGES.map((stage, index) => {
            const learned = learnedSet.has(stage.id);
            return (
              <article
                key={stage.id}
                id={`stage-${stage.id}`}
                className={`stage-card accent-${stage.accent}${learned ? ' is-learned' : ''}`}
              >
                <div className="stage-rail" aria-hidden="true">
                  <span className="stage-dot">{learned ? <Check size={13} /> : String(index + 1).padStart(2, '0')}</span>
                  {index < LEARNING_STAGES.length - 1 && <span className="stage-line" />}
                </div>

                <div className="stage-body">
                  <header className="stage-head">
                    <div className="stage-head-copy">
                      <span className="stage-code">
                        {stage.code} · {stage.duration}
                      </span>
                      <h3>{stage.title}</h3>
                      <p className="stage-tagline">{stage.tagline}</p>
                    </div>
                    <button
                      type="button"
                      className={`learn-toggle${learned ? ' is-learned' : ''}`}
                      aria-pressed={learned}
                      onClick={() => onToggleLearned(stage.id)}
                      title={learned ? '点击取消「已学」标记' : '学完这一站后标记为已学'}
                    >
                      <span className="learn-toggle-mark" aria-hidden="true">
                        {learned && <Check size={13} />}
                      </span>
                      {learned ? '已学会' : '标记已学'}
                    </button>
                  </header>

                  <p className="stage-goal">
                    <Target size={15} />
                    <span>
                      <strong>学完能做到：</strong>
                      {stage.goal}
                    </span>
                  </p>

                  <div className="stage-cols">
                    <div className="stage-col">
                      <h4>
                        <Lightbulb size={14} /> 必须掌握
                      </h4>
                      <ul className="stage-concepts">
                        {stage.concepts.map((concept) => (
                          <li key={concept}>{concept}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="stage-col">
                      <h4>
                        <TerminalIcon size={14} /> 关键命令 <em>点开看参数区别</em>
                      </h4>
                      <div className="stage-cmds">
                        {stage.commands.map((id) => {
                          const cmd = COMMANDS[id];
                          return (
                            <Link key={id} to={`/mindmap?cmd=${id}`} className="stage-cmd">
                              <span className="stage-cmd-main">
                                <code>{cmd.name}</code>
                                <span>{cmd.tagline}</span>
                              </span>
                              <MindMapIcon size={14} />
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <p className="stage-check">
                    <span className="stage-check-label">自测</span>
                    {stage.selfCheck}
                  </p>

                  <footer className="stage-foot">
                    <Link to={`/graph?focus=${stage.graphFocus}`} className="stage-link">
                      <GraphIcon size={14} /> 知识图谱 · {COMMANDS[stage.graphFocus].name}
                    </Link>
                    <Link to={`/mindmap?cmd=${stage.mindmap}`} className="stage-link">
                      <MindMapIcon size={14} /> 参数脑图 · {COMMANDS[stage.mindmap].name}
                    </Link>
                    {stage.task ? (
                      <Link to={stage.task.to} className="stage-task">
                        <span>
                          <small>{stage.task.note}</small>
                          {stage.task.label}
                        </span>
                        <ArrowRight size={15} />
                      </Link>
                    ) : (
                      <span className="stage-next">
                        {index === LEARNING_STAGES.length - 1
                          ? '路线终点'
                          : `下一站：${LEARNING_STAGES[index + 1].title.split('：')[0]}`}
                      </span>
                    )}
                  </footer>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 场景任务 · 事故现场预览                                            */}
      {/* ---------------------------------------------------------------- */}
      <section id="cases" aria-labelledby="cases-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">场景任务 · 事故现场 / CASE FILES</p>
            <h2 id="cases-title">路线终点：四个篇章，十二起事故</h2>
          </div>
          <p>
            事故现场是「场景任务」里的高压排障模块：合并、回滚、重置、强制推送各三案，覆盖「推没推、是不是共享分支、能不能改写历史」这些真实判断；
            当前 {completedCases} / {ALL_CASES.length} 起已通关，全部任务与徽章说明在场景任务页。
          </p>
        </div>

        <div className="chapter-grid">
          {SCENARIO_MODULES.map((mod) => {
            const items = casesOfModule(mod.id);
            const doneCount = items.filter((item) => progress.cases[item.id]?.completed).length;
            const first = items[0];
            return (
              <article key={mod.id} className={`planned-card chapter-card accent-${mod.accent}`}>
                <div className="planned-top">
                  <span className="planned-code">
                    {mod.code} · {mod.kicker}
                  </span>
                  <span className="planned-chip is-live">{items.length} 案</span>
                </div>
                <h3>{mod.title}</h3>
                <p>{mod.desc}</p>
                <p className="chapter-path">{mod.path}</p>
                <div className="chapter-foot">
                  <span>
                    已通关 {doneCount} / {items.length}
                  </span>
                  <Link to={`/cases/${first.id}`}>
                    从 {first.code} 开始 <ArrowRight size={13} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>

        <div className="cases-more">
          <Link to="/tasks" className="cases-more-link">
            <Target size={16} />
            <span>
              <small>场景任务页</small>
              查看全部 12 起任务、过关方式与四枚徽章口径
            </span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 当前开放内容                                                      */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="上线内容">
        <div className="roadmap">
          <div className="roadmap-copy">
            <span className="roadmap-label">上线内容 / NOW LIVE</span>
            <p>
              学习路线（6 站）、知识图谱（{ORDERED_COMMANDS.length} 个命令 / {GRAPH_EDGES.length} 条关系）、参数脑图（{TOTAL_PARAM_LEAVES}{' '}
              个参数节点）与事故现场四个篇章（{ALL_CASES.length} 起案例）已全部上线；后续会继续补充更多命令参数与跨分支协作场景。
            </p>
          </div>
          <div className="roadmap-pills" aria-label="已上线篇章">
            {SCENARIO_MODULES.map((mod) => (
              <span key={mod.id} className="roadmap-pill">
                {mod.short}
                <em>3 案</em>
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
