# GitAtlas · Git 命令学习地图

**先把 Git 命令学明白，再去事故现场。**

GitAtlas 是一个纯前端、可边学边练的 Git 命令学习网站：用 **6 站学习路线** 组织知识，用 **知识图谱** 理清命令之间的关系，用 **参数脑图** 讲清同一命令不同参数的区别与适用场景，最后在 **场景任务 · 事故现场** 的 12 起真实事故里，亲手用真实 Git 命令把仓库修好。

> 所有演练都在浏览器内的 TypeScript 模拟器里完成，不连接真实仓库、不会改动你本机的任何代码。

![GitAtlas 首页：学习路线](docs/screenshots/01-home.png)

## 目录

- [页面截图](#页面截图)
- [功能特性](#功能特性)
- [事故现场 · 12 起案例](#事故现场--12-起案例)
- [技术栈](#技术栈)
- [本地运行与编译](#本地运行与编译)
- [测试与验证](#测试与验证)
- [部署说明](#部署说明)
- [项目结构](#项目结构)

## 页面截图

### 学习路线首页

首页按「心智模型 → 第一次提交 → 分支与合并 → 撤销与找回 → 远程协作 → 场景任务」6 站串联；每站提供必学概念、关键命令（直达参数脑图）、知识图谱入口、场景任务入口与自测问题，进度保存在浏览器本地。

![学习路线首页](docs/screenshots/01-home.png)

### 知识图谱

把 15 个核心命令连成一张「交通图」：主流程、分支合并、远程同步、撤销恢复、观察诊断、易混对比、高风险组合 7 类关系共 20 条连线；选中节点自动高亮相邻关系，右侧列出每一条关系的方向与说明，详情面板可直连参数脑图与对应事故案例。

![知识图谱](docs/screenshots/02-graph.png)

### 参数脑图

按「参数维度 → 具体参数」展开的 101 个参数节点，逐个写清与同组参数的区别和适用场景；可筛选命令、折叠分支、复制示例命令。

![参数脑图](docs/screenshots/03-mindmap.png)

### 场景任务 · 事故现场

事故现场分为 **合并篇、回滚篇、重置篇、强制推送篇** 四个篇章，每篇 3 起案例，共 12 起。每案都按「读现场 → 做判断 → 终端修复 → 验收获章」四步推进。

![场景任务 · 四篇章总览](docs/screenshots/04-tasks.png)

### 案例现场

每个案例都有独立的隔离仓库状态、提交拓扑图、阶段目标清单、现场判断选项与带自动补全的模拟终端；每一步都会真实执行 Git 命令并给出与真实 Git 一致的输出。

![案例现场](docs/screenshots/05-case.png)

## 功能特性

- **学习路线（6 站）**：从工作区 / 暂存区 / 本地仓库 / 远程仓库的心智模型出发，走到 `add`、`commit`、`merge`、`reset`、`revert`、`push` 等 15 个核心命令；每站可标记「已学」，首页进度条与路线图实时更新。
- **知识图谱**：15 个命令节点 + 20 条关系，覆盖 7 类连线（主流程、分支合并、远程同步、撤销恢复、观察诊断、易混对比、高风险组合）；支持按命令聚焦、节点拖拽/点选、关系高亮与详情联动。
- **参数脑图**：15 个命令、101 个参数节点，从「参数维度」到「具体参数」逐层展开，重点解释近义参数之间的差别（例如 `reset --soft / --mixed / --hard`、`merge --no-ff / --ff-only / --squash`、`push --force-with-lease / --force`），并给出适用场景与可复制示例。
- **场景任务 · 事故现场**：4 篇章 × 3 案的复杂场景演练，覆盖坏合并回滚、合并回滚的再回滚、夹心多提交回滚、WIP 提交撤回、`reset --hard` 误删恢复、本地误合撤回、`--force-with-lease` 重推个人分支、报 `stale info` 后改用 fetch + merge 的共享分支整合、误强推恢复原状等真实事故。
- **模拟 Git 引擎**：纯 TypeScript 实现提交图、分支/远端引用、暂存区、工作区、`ORIG_HEAD` 与 `reflog`；支持 `status / log / diff / reflog / branch / switch / checkout / merge / reset / revert / commit / add / push / fetch / remote / help / clear` 等命令及常用参数；失败命令不会留下半截状态，并会记录越界/违规操作。
- **保护策略校验**：模拟受保护分支、仓库策略与 pre-push 校验，区分「裸 `--force` 被拒」「`--force-with-lease` 因远端已更新报 `stale info`」等真实拦截，引导正确姿势而非硬推。
- **四枚验收徽章**：
  - `solved`：目标全部达成
  - `safe`：全程零越界、未触发保护分支或仓库策略违规
  - `clean`：零失败命令，一次走通
  - `judge`：现场判断全部正确
- **本地持久化**：学习进度、案例会话与徽章全部保存在浏览器 `localStorage`，刷新不丢；不依赖后端与账号。
- **无障碍与动效**：语义化标签、跳转主内容链接、键盘可操作；动效仅作用于 GPU 属性，并尊重 `prefers-reduced-motion`。

## 事故现场 · 12 起案例

| 篇章 | 编号 | 事故场景 | 核心考点 |
| --- | --- | --- | --- |
| 合并篇 | M1 | 坏合并已经提交，发布前五分钟 | 已在本地提交、未推送的坏合并：`reset` 回卷后重新合并 |
| 合并篇 | M2 | 回滚已上线，修复完成要重新发布 | 对「回滚提交」再次 `revert`，或重新合并 |
| 合并篇 | M3 | 快进发布上线，三个提交要一起撤回 | `revert` 范围 / 合并回滚 vs 强推共享分支 |
| 回滚篇 | R1 | 合并上线后算错账，紧急回滚不能误伤后续修复 | `git revert -m 1 <merge-sha>` 指明主线父提交 |
| 回滚篇 | R2 | 回滚过头：只把误撤的发票导出找回来 | `revert` 对回滚提交的再回滚 |
| 回滚篇 | R3 | 夹心回滚：撤掉首尾坏提交，中间修复不能动 | `git revert --no-commit` 从新到旧批量回滚再统一提交 |
| 重置篇 | S1 | 手滑提交了 WIP：撤回提交，改动留在暂存区 | `git reset --soft HEAD~1` 与 `--mixed` / `--hard` 的区别 |
| 重置篇 | S2 | `reset --hard` 手滑多退三步，三个本地提交找回 | `git reflog` + `git reset --hard HEAD@{1}` |
| 重置篇 | S3 | 本地误合实验分支（未推送），用 `ORIG_HEAD` 干净撤回 | `git reset --hard ORIG_HEAD` vs `revert -m 1` |
| 强制推送篇 | F1 | PR 前整理个人分支：把已推送的修复与 wip 合成一个提交再重推 | `git push --force-with-lease`（裸 `--force` 会被策略拒绝） |
| 强制推送篇 | F2 | 同事在你之后推了同一分支：先 fetch 看清，整合后普通推送 | `fetch` → `merge` → 普通 `push`；直接强推会 `stale info` 或覆盖同事提交 |
| 强制推送篇 | F3 | 误强推：把两个提交压成一个还覆盖了远端，如何恢复原状 | `reflog` / `ORIG_HEAD` 找回 → `reset --hard` → `--force-with-lease` |

## 技术栈

- **框架**：React 19 + TypeScript（strict）+ Vite 8 + React Router 7
- **测试**：Vitest 5（Node 环境，覆盖模拟器与 12 起案例的可解性/错误路径）+ `playwright-core` 端到端验证脚本
- **样式**：纯手写 CSS（无 UI 组件库），主题为「工程蓝图 × 地铁线路图」；字体 `Space Grotesk` / `JetBrains Mono`（`@fontsource-variable` 本地打包，无外网字体请求）
- **图标**：自绘 SVG，不依赖 emoji
- **数据**：命令文档、参数脑图、知识图谱关系与 12 起案例全部为本地静态数据，无后端服务

## 本地运行与编译

环境要求：**Node.js ≥ 20.19（或 ≥ 22.12）**、npm ≥ 10。

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务（默认 http://localhost:5173）
npm run dev

# 3. 类型检查 + 生产构建，产物输出到 dist/
npm run build

# 4. 本地预览生产构建（默认 http://localhost:4173）
npm run preview
```

常用页面路由：

| 路径 | 页面 |
| --- | --- |
| `/` | 学习路线首页 |
| `/graph` | 知识图谱（可带 `?focus=merge` 等参数聚焦命令） |
| `/mindmap` | 参数脑图（可带 `?cmd=reset` 等参数打开命令） |
| `/tasks` | 场景任务 · 四篇章总览 |
| `/cases/m1` … `/cases/f3` | 12 起事故案例现场 |

## 测试与验证

```bash
# 单元测试：模拟器命令语义 + 12 起案例的推荐解、备选解与错误路径
npm test

# 端到端验证（需先启动 npm run dev，本机安装 Google Chrome）
node scripts/verify.mjs            # 基础页面与核心交互
node scripts/verify-interactions.mjs
node scripts/verify-learn.mjs      # 学习路线与首页
node scripts/verify-chapters.mjs   # 四篇章 12 案逐案通关 + 越界/lease 行为
```

说明：`scripts/verify-*.mjs` 默认访问 `http://localhost:5173`，并调用 macOS 上 `/Applications/Google Chrome.app` 的无头模式；其他环境可通过环境变量 `BASE_URL` 指定站点地址，并按需调整脚本内的浏览器可执行文件路径。

## 部署说明

本项目是纯静态单页应用（SPA），执行 `npm run build` 后，将 `dist/` 目录整体交给任意静态服务器即可。

### 方式一：Nginx（推荐）

由于使用 HTML5 History 路由，需要把未命中的路径回退到 `index.html`：

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/git-atlas/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # 带哈希的静态资源可长期缓存
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

### 方式二：本地或内网静态服务

```bash
npm run build
npm run preview -- --host 0.0.0.0 --port 4173
```

或使用任意静态服务器托管 `dist/`，但同样需配置 SPA 回退：

```bash
npx serve -s dist -l 4173
```

### 方式三：一键部署到 GitCode AI Space（`deploy.sh`）

项目自带部署脚本 `deploy.sh`，会自动完成：**单元测试 → 以 Space 基路径构建 → 同步 `dist/` 到静态空间仓库（保留 `.git` 与 `README.md` 空间元数据）→ 提交并推送**，推送后由 GitCode AI Space 自动更新站点。

```bash
# 首次使用：准备好静态空间仓库（默认放在项目同级目录 ../gitlas）
# git clone <你的 Space 仓库地址> ../gitlas

# 完整部署：测试 + 构建 + 同步 + 提交 + 推送
./deploy.sh
# 或 npm run deploy

# 常用选项
./deploy.sh --no-push       # 演练：只构建、同步并本地提交，不推送
./deploy.sh --skip-tests    # 跳过单元测试
./deploy.sh --skip-build    # 复用现有 dist/
./deploy.sh -m "更新文案"    # 自定义提交信息
./deploy.sh -h              # 查看帮助
```

默认部署参数（均可通过环境变量覆盖）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SPACE_BASE` | `/online-space/bb95afc3deab43eb89464942fb5e912e` | 站点部署前缀，自动写入 Vite `base` 与路由 `basename` |
| `DEPLOY_DIR` | `../gitlas` | 静态空间仓库目录 |
| `DEPLOY_BRANCH` | `main` | 推送分支 |
| `REMOTE_NAME` | `origin` | 推送远端 |

```bash
# 示例：部署到另一个 Space
SPACE_BASE=/online-space/<space-id> DEPLOY_DIR=../my-space ./deploy.sh
```

> 前提：页面路由基于 HTML5 History，GitCode AI Space 已支持静态空间内的路由回退；若迁移到不支持回退的静态托管，请参考下方方式四补充 404 回退规则。

### 方式四：GitHub Pages / 其他子路径部署

站点基路径由环境变量 `APP_BASE` 注入，无需手动改代码：

```bash
# 构建到 /git-atlas/ 子路径
APP_BASE=/git-atlas/ npm run build
```

- `vite.config.ts` 会把 `APP_BASE` 规范化为 Vite `base`（未设置时为 `/`）；
- `src/main.tsx` 的 `BrowserRouter basename` 会自动跟随 `import.meta.env.BASE_URL`。

因为 History 路由直接刷新子路径会 404，GitHub Pages 需额外配置 404 回退（如复制 `index.html` 为 `404.html`，或改用 Hash 路由）。

### 方式五：容器 / 任意对象存储

- `dist/` 为纯静态文件，可直接上传至对象存储 + CDN，并设置「404 回退到 `index.html`」。
- 也可用 Nginx 基础镜像封装 `dist/` 打成容器镜像，仅需暴露 80 端口并保留上述 `try_files` 配置。

> 注意：本项目所有数据与逻辑都在浏览器端，无需数据库、无需服务端环境变量；用户的学习进度只保存在各自浏览器的 `localStorage` 中。

## 项目结构

```text
git-atlas/
├── deploy.sh                   # 一键部署脚本（构建 → 同步静态空间仓库 → 提交推送）
├── docs/
│   └── screenshots/            # README 截图（GitHub 相对路径引用）
├── public/
│   └── favicon.svg
├── scripts/                    # 基于 playwright-core 的端到端验证脚本
│   ├── verify.mjs
│   ├── verify-interactions.mjs
│   ├── verify-learn.mjs
│   └── verify-chapters.mjs
├── src/
│   ├── components/             # 站点头部、知识图谱、参数脑图、模拟终端、弹窗等
│   ├── data/
│   │   ├── commands.ts         # 15 个命令文档 + 20 条图谱关系 + 101 个参数节点
│   │   ├── curriculum.ts       # 6 站学习路线
│   │   ├── catalog.ts          # 四篇章与 12 案目录
│   │   ├── cases.ts            # 合并篇 M1–M3
│   │   ├── cases-revert.ts     # 回滚篇 R1–R3
│   │   ├── cases-reset.ts      # 重置篇 S1–S3
│   │   ├── cases-force.ts      # 强制推送篇 F1–F3
│   │   └── types.ts
│   ├── lib/
│   │   ├── badges.tsx          # 四枚验收徽章口径
│   │   └── storage.ts          # localStorage 持久化
│   ├── sim/
│   │   ├── model.ts            # 仓库 / 提交 / 引用模型
│   │   ├── engine.ts           # Git 命令模拟器与保护策略
│   │   └── revisions.ts        # 修订号解析（HEAD~n、SHA、reflog 等）
│   ├── pages/                  # 首页 / 知识图谱 / 参数脑图 / 场景任务 / 案例现场
│   ├── styles/global.css       # 全站样式与响应式
│   ├── test/                   # Vitest 单元测试
│   ├── App.tsx                 # 路由与全局状态
│   └── main.tsx
├── index.html
├── package.json
├── vite.config.ts
├── vitest.config.ts
└── tsconfig.json
```

## 后续计划

- 补充 `stash`、`rebase`、`cherry-pick`、`restore` 等命令文档与对应场景
- 继续扩展跨分支协作、发布列车等复杂事故案例
- 增加更多学习路线与命令速查卡片
