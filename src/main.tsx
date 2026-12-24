import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles/global.css';
import App from './App';

const container = document.getElementById('root');
if (!container) {
  throw new Error('找不到挂载节点 #root');
}

/**
 * 路由 basename 跟随 Vite 的 BASE_URL：
 * - 根路径部署时 BASE_URL 为 `/`，basename 为 `/`；
 * - 子路径部署时 BASE_URL 为 `/online-space/<id>/`，basename 为 `/online-space/<id>`。
 */
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

createRoot(container).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
