import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { SiteHeader } from './components/SiteHeader';
import { ArrowLeft } from './components/icons';
import { getCase } from './data/catalog';
import { loadLearning, loadProgress, toggleLearned, type LearningState, type ProgressState } from './lib/storage';
import { CasePage } from './pages/CasePage';
import { GraphPage } from './pages/GraphPage';
import { HomePage } from './pages/HomePage';
import { MindMapPage } from './pages/MindMapPage';
import { TasksPage } from './pages/TasksPage';

interface CaseRouteProps {
  progress: ProgressState;
  onProgressChange: () => void;
}

/** /cases/:caseId 路由包装：按案例 id 取定义，并用 key 保证切换案例时重置工作区状态 */
function CaseRoute({ progress, onProgressChange }: CaseRouteProps) {
  const { caseId } = useParams();
  const def = getCase(caseId);
  if (!def) return <NotFound />;
  return <CasePage key={def.id} def={def} progress={progress} onProgressChange={onProgressChange} />;
}

function NotFound() {
  return (
    <div className="page not-found">
      <p className="eyebrow">404 / LOST ON THE LINE</p>
      <h1>这条学习线路还没开通。</h1>
      <p>
        可能是地址写错了，或者案例编号不存在。目前开放的是：学习路线、知识图谱、参数脑图，以及事故现场四个篇章（合并 / 回滚 / 重置 /
        强制推送）的 12 起案例：M1–M3、R1–R3、S1–S3、F1–F3。
      </p>
      <div className="not-found-actions">
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={16} /> 回到学习路线
        </Link>
        <Link to="/graph" className="btn btn-ghost">
          打开知识图谱
        </Link>
      </div>
    </div>
  );
}

function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="site-foot-inner">
        <span>GitAtlas · Git 命令学习地图 — 学习路线 / 知识图谱 / 参数脑图 / 场景任务；纯浏览器模拟，不会触碰你的真实仓库。</span>
        <span className="foot-meta">15 个核心命令 · 事故现场 4 篇章 · 12 案</span>
      </div>
    </footer>
  );
}

export default function App() {
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [learning, setLearning] = useState<LearningState>(() => loadLearning());
  const location = useLocation();
  const refreshProgress = useCallback(() => setProgress(loadProgress()), []);
  const handleToggleLearned = useCallback((stageId: string) => setLearning(toggleLearned(stageId)), []);

  useEffect(() => {
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1));
      const raf = window.requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname, location.hash]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <SiteHeader learning={learning} />
      <main id="main-content" className="site-main">
        <Routes>
          <Route
            path="/"
            element={<HomePage progress={progress} learning={learning} onToggleLearned={handleToggleLearned} />}
          />
          <Route path="/graph" element={<GraphPage />} />
          <Route path="/mindmap" element={<MindMapPage />} />
          <Route path="/tasks" element={<TasksPage progress={progress} />} />
          <Route
            path="/cases/:caseId"
            element={<CaseRoute progress={progress} onProgressChange={refreshProgress} />}
          />
          <Route path="/cases" element={<Navigate to="/tasks" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <SiteFooter />
    </div>
  );
}
