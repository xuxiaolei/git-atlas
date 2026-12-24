import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 规范化站点基路径：始终返回以 `/` 开头并以 `/` 结尾的路径。
 * - 未设置 APP_BASE 或为 `/` 时，站点部署在根路径；
 * - 子路径部署（如 GitCode AI Space）时，通过 `APP_BASE=/online-space/<id> npm run build` 注入。
 *
 * @param {string | undefined} raw 环境变量 APP_BASE 的原始值
 * @returns {string} 规范化后的 Vite `base`
 */
function normalizeBase(raw) {
  const value = (raw ?? '').trim();
  if (!value || value === '/') return '/';
  return `/${value.replace(/^\/+|\/+$/g, '')}/`;
}

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: false },
  base: normalizeBase(process.env.APP_BASE),
});
