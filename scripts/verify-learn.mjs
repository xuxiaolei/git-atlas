import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errors = [];
const failures = [];

function check(cond, msg) {
  if (cond) console.log(`PASS  ${msg}`);
  else {
    failures.push(msg);
    console.log(`FAIL  ${msg}`);
  }
}

async function makePage(context) {
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${page.url()} :: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${page.url()} :: ${err.message}`));
  return page;
}

/* ---------------------------- 桌面端 ---------------------------- */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const page = await makePage(ctx);

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

check((await page.title()).includes('Git 命令学习地图'), '首页标题为「GitAtlas · Git 命令学习地图」');
check((await page.locator('.stage-card').count()) === 6, '首页学习路线有 6 站');
check((await page.locator('.tool-card').count()) === 3, '三个工具入口：图谱 / 脑图 / 场景任务');
check((await page.locator('.chapter-card').count()) === 4, '首页预览事故现场四个篇章');
check((await page.locator('.hero-route .hr-row').count()) === 6, 'Hero 路线卡片包含 6 个站点');

// 标记已学 + 持久化
await page.locator('.learn-toggle').first().click();
check((await page.locator('.head-progress').innerText()).replace(/\s+/g, ' ').includes('已学 1 / 6'), '标记已学后顶栏进度变为 1 / 6');
await page.reload({ waitUntil: 'networkidle' });
check((await page.locator('.head-progress').innerText()).replace(/\s+/g, ' ').includes('已学 1 / 6'), '刷新后学习进度保留');
check((await page.locator('.stage-card').first().getAttribute('class'))?.includes('is-learned') === true, '已学站点卡片带 is-learned 状态');
await page.locator('.learn-toggle').first().click();
check((await page.locator('.head-progress').innerText()).replace(/\s+/g, ' ').includes('已学 0 / 6'), '再次点击可取消已学');

// 锚点滚动
await page.locator('.hero-actions a[href="#path"]').click();
await page.waitForTimeout(700);
const scrolled = await page.evaluate(() => window.scrollY);
check(scrolled > 300, `点击「开始学习路线」滚动到路线区域（scrollY=${Math.round(scrolled)}）`);

// 从首页命令芯片进入脑图
await page.locator('.stage-cmd').first().click();
await page.waitForURL(/\/mindmap\?cmd=status/);
check((await page.locator('.mm-command-name').innerText()) === 'git status', '首页关键命令芯片直达对应参数脑图');

// 顶栏 CTA 跳到下一站锚点
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.locator('.head-cta').click();
await page.waitForTimeout(700);
check(page.url().includes('#stage-') && (await page.evaluate(() => window.scrollY)) > 100, '顶栏「继续学习」跳到未学站点锚点');

/* ---------------------------- 知识图谱 ---------------------------- */
await page.goto(`${BASE}/graph`, { waitUntil: 'networkidle' });
check((await page.locator('.kg-node').count()) === 15, '知识图谱渲染 15 个命令节点');
check((await page.locator('.kg-edge').count()) === 20, '知识图谱渲染 20 条关系边');
check((await page.locator('.dp-name').innerText()) === 'git commit', '默认选中 git commit 并展示详情');

await page.locator('.kg-node[aria-label^="git reset"]').click();
await page.waitForTimeout(150);
check((await page.locator('.dp-name').innerText()) === 'git reset', '点击节点切换详情为 git reset');
check(page.url().includes('focus=reset'), '选中节点同步到 URL focus 参数');
check((await page.locator('.dp-relations .dp-relation').count()) === 4, 'git reset 详情列出 4 条关系');
check((await page.locator('.dp-relations .dp-relation.kind-danger').count()) === 1, 'git reset 关系包含高风险组合（reset → push）');

// 键盘操作
await page.locator('.kg-node[aria-label^="git merge"]').focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
check((await page.locator('.dp-name').innerText()) === 'git merge', '键盘 Enter 可选中节点 git merge');

// 关系跳转
await page.locator('.dp-relations .dp-relation-link').first().click();
await page.waitForTimeout(150);
const relationTarget = (await page.locator('.dp-name').innerText()).replace('git ', '');
check(page.url().includes(`focus=${relationTarget}`), `点击关系条目可跳到相邻命令（${relationTarget}）`);

// 图谱 → 脑图
await page.locator('.dp-actions a.btn-primary').click();
await page.waitForURL(/\/mindmap\?cmd=/);
check((await page.locator('.mm-command-name').innerText()).startsWith('git '), '详情面板「打开参数脑图」跳转正确');

/* ---------------------------- 参数脑图 ---------------------------- */
await page.goto(`${BASE}/mindmap?cmd=reset`, { waitUntil: 'networkidle' });
check((await page.locator('.mm-command-name').innerText()) === 'git reset', '脑图页按 cmd=reset 打开 git reset');
check((await page.locator('.mm-cmd').count()) === 15, '命令列表包含 15 个命令');
check((await page.locator('.pm-leaf').count()) === 9, 'git reset 脑图默认展开 9 个参数叶子');
check((await page.locator('.mm-detail-syntax code').innerText()) === 'git reset --soft <提交>', '默认选中第一个参数 --soft');

await page.locator('.pm-leaf', { hasText: '指针、暂存区、工作区全部回退' }).click();
await page.waitForTimeout(120);
check((await page.locator('.mm-detail-syntax code').innerText()) === 'git reset --hard <提交>', '点击参数叶子更新详情为 --hard');
check((await page.locator('.mm-detail').getAttribute('class'))?.includes('tone-danger') === true, '--hard 详情标记为高风险语气');
check((await page.locator('.mm-example code').innerText()).includes('git reset --hard HEAD^1'), '--hard 展示示例命令');

// 复制示例命令
await page.locator('.mm-example .copy-btn').click();
await page.waitForTimeout(150);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(clip === 'git reset --hard HEAD^1', '点击复制按钮把示例命令写入剪贴板');
check((await page.locator('.mm-example .copy-btn').innerText()).includes('已复制'), '复制按钮显示「已复制」反馈');

// 分组折叠
await page.locator('.pm-group', { hasText: '三档力度' }).click();
await page.waitForTimeout(120);
check((await page.locator('.pm-leaf').count()) === 6, '收起「三档力度」后隐藏 3 个参数叶子');
await page.locator('.pm-group', { hasText: '三档力度' }).click();
await page.waitForTimeout(120);
check((await page.locator('.pm-leaf').count()) === 9, '再次点击展开恢复 9 个参数叶子');

// 同组参数切换
await page.locator('.mm-sibling', { hasText: 'git reset --soft <提交>' }).click();
await page.waitForTimeout(100);
check((await page.locator('.mm-detail-syntax code').innerText()) === 'git reset --soft <提交>', '同组参数按钮可快速切换对比');

// 筛选
await page.locator('.mm-search input').fill('revert');
await page.waitForTimeout(150);
const filtered = await page.locator('.mm-cmd code').allInnerTexts();
check(filtered.length >= 1 && filtered.every((t) => t.includes('revert')), `筛选 revert 只剩相关命令（${filtered.join(', ')}）`);
await page.locator('.mm-search input').fill('');
await page.waitForTimeout(100);

// 切换命令
await page.locator('.mm-cmd').filter({ has: page.locator('code', { hasText: /^git merge$/ }) }).click();
await page.waitForTimeout(150);
check(page.url().includes('cmd=merge'), '点击命令列表切换 URL 到 cmd=merge');
check((await page.locator('.mm-command-name').innerText()) === 'git merge', '切换后标题为 git merge');
check((await page.locator('.mm-detail-syntax code').innerText()) === 'git merge <分支>', '切换后默认选中第一个参数');

/* ---------------------------- 场景任务 ---------------------------- */
await page.goto(`${BASE}/tasks`, { waitUntil: 'networkidle' });
check((await page.locator('.case-card').count()) === 12, '场景任务页展示全部 12 起事故案例');
check((await page.locator('.module-head').count()) === 4, '场景任务页分为四个篇章模块');
check((await page.locator('.chapter-card').count()) === 4, '场景任务页四篇章总览卡片');
const moduleTitles = await page.locator('.module-head h2').allInnerTexts();
check(moduleTitles.join('|').includes('合并篇') && moduleTitles.join('|').includes('强制推送篇'), '四个篇章标题齐全（合并 / 回滚 / 重置 / 强制推送）');
await page.locator('.case-title a').first().click();
await page.waitForURL(/\/cases\/m1/);
await page.waitForTimeout(200);
check((await page.locator('.decision-option').count()) === 3, '从场景任务进入 M1 仍弹出开场判断');
check((await page.locator('.crumb').innerText()).includes('场景任务'), '案例页面包屑指向场景任务');

/* ---------------------------- 404 ---------------------------- */
await page.goto(`${BASE}/not-a-route`, { waitUntil: 'networkidle' });
check((await page.locator('.not-found h1').innerText()).includes('学习线路'), '未知路由展示 404 并引导回学习路线');

/* ---------------------------- 移动端 ---------------------------- */
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
const mobile = await makePage(mctx);
await mobile.goto(`${BASE}/`, { waitUntil: 'networkidle' });
check((await mobile.locator('.site-nav .nav-link').count()) === 4, '移动端主导航展示 4 个入口');
const overflowHome = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check(!overflowHome, '移动端首页无横向溢出');
await mobile.goto(`${BASE}/graph?focus=reset`, { waitUntil: 'networkidle' });
const overflowGraph = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check(!overflowGraph, '移动端知识图谱页无整页横向溢出（画布内部滚动）');
await mobile.goto(`${BASE}/mindmap?cmd=reset`, { waitUntil: 'networkidle' });
check(await mobile.locator('.pm-mobile-hint').isVisible(), '移动端脑图显示「左右滑动」提示');
const overflowMm = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check(!overflowMm, '移动端参数脑图页无整页横向溢出');

console.log('\nconsole errors:', errors.length ? errors : 'none');
console.log(`result: ${failures.length === 0 ? 'ALL PASS' : `${failures.length} FAILED`}`);
if (errors.length || failures.length) process.exitCode = 1;
await browser.close();
