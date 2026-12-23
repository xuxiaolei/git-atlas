import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { MiniGraph } from '../components/CommitGraph';
import {
  ArrowRight,
  Clock,
  Compass,
  FileText,
  GraphIcon,
  MindMapIcon,
  RouteIcon,
  Target,
  Terminal as TerminalIcon,
} from '../components/icons';
import { ALL_CASES, SCENARIO_MODULES, casesOfModule } from '../data/catalog';
import type { CaseDefinition } from '../data/types';
import { BADGE_GUIDE, BADGE_ICONS } from '../lib/badges';
import type { ProgressState } from '../lib/storage';

interface TasksPageProps {
  progress: ProgressState;
}

const HOW_STEPS = [
  {
    icon: FileText,
    title: '读懂案情与拓扑',
    text: '先看案情简报与现场规则，再对照提交拓扑。点击任意节点，查看它的 SHA、父提交与变更文件。',
  },
  {
    icon: Compass,
    title: '做出现场判断',
    text: '判断「是否已推送、是否共享」，选出第一步方向。选对才解锁终端；选错不拦路，但会记入「判断准确」徽章。',
  },
  {
    icon: TerminalIcon,
    title: '在终端里修复',
    text: '执行真实的 git 命令，状态机逐步重放。遇到冲突时进入「冲突调解室」，决定文件的最终内容。',
  },
  {
    icon: Target,
    title: '验收与复盘',
    text: '按最终状态判定目标，不要求命令逐字一致。通关后解锁 4 枚徽章，并回放你的操作路径与推荐解法。',
  },
];

/**
 * 单张案例卡片：拓扑缩略图 + 标题 + 钩子 + 标签 + 状态。
 * @param props.def 案例定义
 * @param props.record 该案的历史进度记录（未通关时为 undefined）
 */
function CaseCard({ def, record }: { def: CaseDefinition; record?: ProgressState['cases'][string] }) {
  const done = Boolean(record?.completed);
  return (
    <article className={`case-card accent-${def.accent}`}>
      <div className="case-top">
        <span className="case-code">{def.code}</span>
        <span className="case-index">/ {def.index}</span>
        <span className={`case-state ${done ? 'is-done' : ''}`}>
          {done && record ? `已通关 · 最佳 ${record.bestBadges}/4` : '待处理'}
        </span>
      </div>
      <div className="case-graph">
        <MiniGraph state={def.initialState} />
      </div>
      <h3 className="case-title">
        <Link to={`/cases/${def.id}`}>{def.title}</Link>
      </h3>
      <p className="case-hook">{def.hook}</p>
      <ul className="case-tags" aria-label="涉及知识点">
        {def.tags.map((tag) => (
          <li key={tag} className="tag">
            {tag}
          </li>
        ))}
      </ul>
      <div className="case-foot">
        <span className="meta">
          <Clock size={13} /> {def.duration}
        </span>
        <span className="meta">{def.difficulty}</span>
        <span className="case-go">
          进入现场 <ArrowRight size={14} />
        </span>
      </div>
    </article>
  );
}

/**
 * 场景任务页：事故现场的四个篇章（合并 / 回滚 / 重置 / 强制推送）各列三起事故，
 * 每篇带篇章进度、先修入口与篇章内案例顺序，另附过关方式、徽章口径与篇章总览。
 */
export function TasksPage({ progress }: TasksPageProps) {
  const completedCount = ALL_CASES.filter((item) => progress.cases[item.id]?.completed).length;
  const completedModules = SCENARIO_MODULES.filter((mod) =>
    casesOfModule(mod.id).every((item) => progress.cases[item.id]?.completed),
  ).length;

  return (
    <div className="page tasks-page">
      <header className="learn-head">
        <div>
          <p className="eyebrow">SCENARIO TASKS / 场景任务</p>
          <h1>
            命令学会了不算数，
            <br />
            放进<em>真实场景</em>里用一次才算。
          </h1>
          <p className="learn-lede">
            场景任务把知识图谱里的关系和参数脑图里的区别，放进有约束、有后果的仓库现场。事故现场共四个篇章——
            <strong>合并、回滚、重置、强制推送</strong>，每篇三起事故：从「还没推送的坏合并」一路练到「远端历史被改写后如何恢复」。
          </p>
          <div className="hero-actions tasks-head-actions">
            <Link to="/cases/m1" className="btn btn-primary">
              从 M1 开始 <ArrowRight size={15} />
            </Link>
            <Link to="/" className="btn btn-ghost">
              <RouteIcon size={15} /> 回学习路线补基础
            </Link>
          </div>
        </div>
        <div className="learn-head-side">
          <div className="head-stat">
            <b>{ALL_CASES.length}</b>
            <span>起事故案例</span>
          </div>
          <div className="head-stat">
            <b>{completedCount}</b>
            <span>已通关</span>
          </div>
          <div className="head-stat">
            <b>{completedModules} / {SCENARIO_MODULES.length}</b>
            <span>篇章全通</span>
          </div>
        </div>
      </header>

      {/* 四个篇章 */}
      <section className="module-stack" aria-labelledby="cases-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">四个篇章 · 十二起事故 / CASE FILES</p>
            <h2 id="cases-title">从合并篇开始，按篇章推进</h2>
          </div>
          <p>
            推荐顺序 M → R → S → F：先把合并篇练熟，再学共享历史上的回滚，接着练本地倒带，最后处理远端历史改写。每篇内部也按 1 → 2 → 3
            由浅入深。
          </p>
        </div>

        {SCENARIO_MODULES.map((mod) => {
          const items = casesOfModule(mod.id);
          const doneCount = items.filter((item) => progress.cases[item.id]?.completed).length;
          const total = items.length;
          return (
            <section
              key={mod.id}
              id={`module-${mod.id}`}
              className={`module-block accent-${mod.accent}`}
              aria-labelledby={`module-${mod.id}-title`}
            >
              <div className="module-head panel">
                <div className="module-head-copy">
                  <p className="eyebrow">
                    {mod.code} · {mod.kicker}
                  </p>
                  <h2 id={`module-${mod.id}-title`}>{mod.title}</h2>
                  <p>{mod.desc}</p>
                  <div className="module-meta">
                    <span>
                      <MindMapIcon size={14} /> 先修建议：
                      {mod.pre.map((link, index) => (
                        <Fragment key={link.label}>
                          {index > 0 && ' · '}
                          <Link to={link.to}>{link.label}</Link>
                        </Fragment>
                      ))}
                    </span>
                    <span>
                      <GraphIcon size={14} /> 关系不清楚？
                      <Link to={mod.graph.to}>在知识图谱里看 {mod.graph.label}</Link>
                    </span>
                  </div>
                </div>
                <div className="module-progress">
                  <span className="module-progress-label">篇章进度</span>
                  <strong>
                    {doneCount}
                    <em> / {total}</em>
                  </strong>
                  <div
                    className="meter"
                    role="progressbar"
                    aria-label={`${mod.short}通关进度`}
                    aria-valuemin={0}
                    aria-valuemax={total}
                    aria-valuenow={doneCount}
                  >
                    <span style={{ transform: `scaleX(${total ? doneCount / total : 0})` }} />
                  </div>
                  <span className="module-progress-note">{mod.path}</span>
                </div>
              </div>

              <div className="cases-grid">
                {items.map((def) => (
                  <CaseCard key={def.id} def={def} record={progress.cases[def.id]} />
                ))}
              </div>
            </section>
          );
        })}
      </section>

      {/* 如何过关 */}
      <section aria-labelledby="how-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">如何过关 / HOW IT WORKS</p>
            <h2 id="how-title">四步，把一场事故拆成可复用的判断</h2>
          </div>
          <p>不需要背命令。先读现场，再选方向，然后在模拟器里一步步验证你的判断。</p>
        </div>
        <ol className="steps">
          {HOW_STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="step">
                <span className="step-num">STEP {String(index + 1).padStart(2, '0')}</span>
                <span className="step-icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* 徽章口径 */}
      <section id="rules" aria-labelledby="rules-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">验收与徽章 / HOW YOU ARE SCORED</p>
            <h2 id="rules-title">四枚徽章，看结果也看过程</h2>
          </div>
          <p>目标全绿只是及格线。零越界、干净解法与判断准确，记录的是你处理事故的方式。</p>
        </div>

        <div className="badge-guide">
          {BADGE_GUIDE.map((item) => {
            const Icon = BADGE_ICONS[item.key];
            return (
              <article key={item.key} className="guide-card">
                <span className="guide-icon" aria-hidden="true">
                  <Icon size={19} />
                </span>
                <h3>{item.label}</h3>
                <p className="guide-desc">{item.desc}</p>
                <p className="guide-long">{item.long}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* 四篇章总览 */}
      <section aria-labelledby="overview-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">四个篇章 / FOUR CHAPTERS</p>
            <h2 id="overview-title">每一篇练的是哪一种判断</h2>
          </div>
          <p>四个篇章共用同一套模拟器、验收与徽章体系；先按顺序通关，再把每篇的关键判断带到真实工作里。</p>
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
                  <span className="planned-chip is-live">已上线 · {items.length} 案</span>
                </div>
                <h3>{mod.title}</h3>
                <p>{mod.desc}</p>
                <ul className="planned-topics">
                  {items.map((item) => (
                    <li key={item.id} title={item.title}>
                      {item.code}
                    </li>
                  ))}
                </ul>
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
      </section>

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
            <small>查关系</small>
            知识图谱：merge / reset / revert / push 怎么连
          </span>
          <ArrowRight size={15} />
        </Link>
        <Link to="/mindmap" className="footnav-link">
          <MindMapIcon size={16} />
          <span>
            <small>查参数</small>
            参数脑图：reset 三档、revert -m 与 --force-with-lease
          </span>
          <ArrowRight size={15} />
        </Link>
      </footer>
    </div>
  );
}
