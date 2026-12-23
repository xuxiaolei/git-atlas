import { Link, NavLink } from 'react-router-dom';
import { LEARNING_STAGES } from '../data/curriculum';
import type { LearningState } from '../lib/storage';
import { ArrowRight } from './icons';

interface SiteHeaderProps {
  learning: LearningState;
}

/** 自绘「地铁路线图」品牌标记：两条线路在换乘站汇合，不使用任何外部图片 */
function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9h7.5l5 5H26" />
      <path d="M6 23h7.5l5-5" />
      <circle cx="6" cy="9" r="2.4" fill="currentColor" stroke="none" />
      <circle cx="6" cy="23" r="2.4" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="14" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="26" cy="14" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

const NAV_ITEMS = [
  { to: '/', label: '学习路线', end: true },
  { to: '/graph', label: '知识图谱', end: false },
  { to: '/mindmap', label: '参数脑图', end: false },
  { to: '/tasks', label: '场景任务', end: false },
];

export function SiteHeader({ learning }: SiteHeaderProps) {
  const learnedSet = new Set(learning.learned);
  const learnedCount = LEARNING_STAGES.filter((stage) => learnedSet.has(stage.id)).length;
  const nextStage = LEARNING_STAGES.find((stage) => !learnedSet.has(stage.id));
  const cta = nextStage
    ? { to: `/#stage-${nextStage.id}`, label: '继续学习' }
    : { to: '/tasks', label: '去场景任务' };

  return (
    <header className="site-head">
      <div className="site-head-inner">
        <Link to="/" className="brand" aria-label="GitAtlas 首页 · 学习路线">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span className="brand-text">
            <strong>GitAtlas</strong>
            <small>Git 命令学习地图</small>
          </span>
        </Link>

        <nav className="site-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="head-right">
          <span className="head-progress" title="学习路线中已标记为「已学」的站点数">
            <span className="status-dot" aria-hidden="true" />
            已学 <b>{learnedCount}</b> / {LEARNING_STAGES.length}
          </span>
          <Link to={cta.to} className="btn btn-primary btn-sm head-cta">
            {cta.label}
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </header>
  );
}
