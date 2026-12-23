/**
 * 四篇章（回滚 / 重置 / 强制推送）端到端验证：
 * 逐案在浏览器里走完「现场判断 → 终端修复 → 验收复盘」，并截图检查页面；
 * 同时校验首页与场景任务页的四篇章结构、跨篇章「下一案」跳转。
 */
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SHOTS = fileURLToPath(new URL('../.shots/', import.meta.url));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

await mkdir(SHOTS, { recursive: true });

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

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${page.url()} :: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${page.url()} :: ${err.message}`));
  return { context, page };
}

async function shot(page, name, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(280);
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage });
}

async function run(page, command) {
  const input = page.locator('#git-terminal-input');
  await input.waitFor({ state: 'visible' });
  await input.click();
  await input.fill(command);
  await input.press('Enter');
  await page.waitForTimeout(160);
}

async function answerDecision(page, label) {
  const modal = page.locator('.modal-panel');
  await modal.waitFor({ state: 'visible' });
  await page.locator('.decision-option', { hasText: label }).click();
  await modal.waitFor({ state: 'detached' });
}

const CASES = [
  {
    id: 'r1',
    code: 'R1',
    decision: 'revert 这次合并，-m 1',
    steps: ['git log --oneline --first-parent -n 4', 'git revert -m 1 a5d9c32', 'git push origin main'],
    goals: 4,
    shot: 'r1-solved',
  },
  {
    id: 'r2',
    code: 'R2',
    decision: '对「撤销发票导出的那个回滚提交」再 revert',
    steps: ['git log --oneline -n 8', 'git revert 0e5b8f2', 'git push origin main'],
    goals: 4,
  },
  {
    id: 'r3',
    code: 'R3',
    decision: '从新到旧回滚 C3 与 C1',
    steps: [
      'git revert --no-commit 4d8f1c9 7c2e5a8',
      'git commit -m "revert: 撤回会员价与优惠叠加"',
      'git push origin main',
    ],
    goals: 3,
    shot: 'r3-solved',
  },
  {
    id: 's1',
    code: 'S1',
    decision: '只移动 HEAD，暂存区与工作区原样保留',
    steps: ['git status', 'git reset --soft HEAD~1'],
    goals: 3,
    shot: 's1-solved',
  },
  {
    id: 's2',
    code: 'S2',
    decision: '用 reflog 找到 reset 前的 HEAD',
    steps: ['git reflog', 'git reset --hard HEAD@{1}'],
    goals: 3,
    shot: 's2-solved',
  },
  {
    id: 's3',
    code: 'S3',
    decision: 'reset --hard 到 ORIG_HEAD',
    steps: ['git log --oneline -n 3', 'git reset --hard ORIG_HEAD'],
    goals: 3,
    shot: 's3-solved',
  },
  {
    id: 'f1',
    code: 'F1',
    decision: '带 lease 的强推：仅在远端仍是你上次看到的状态时才覆盖',
    steps: [
      'git log --oneline -n 4',
      'git reset --soft HEAD~2',
      'git commit -m "fix: 搜索参数空值与排序"',
      'git push --force-with-lease origin feat/search-rewrite',
    ],
    goals: 3,
    shot: 'f1-solved',
  },
  {
    id: 'f2',
    code: 'F2',
    decision: '先 fetch，看清远端有没有新提交再决定',
    steps: [
      'git fetch origin',
      'git log --oneline origin/feat/order-import -n 3',
      'git merge origin/feat/order-import',
      'git push origin feat/order-import',
    ],
    goals: 3,
    shot: 'f2-solved',
  },
  {
    id: 'f3',
    code: 'F3',
    decision: 'reflog / ORIG_HEAD 找回 c8b5e40',
    steps: [
      'git reflog',
      'git reset --hard ORIG_HEAD',
      'git push --force-with-lease origin feat/pricing-formula',
    ],
    goals: 3,
    shot: 'f3-solved',
  },
];

/* ------------------------------------------------------------------ */
/* 1. 场景任务页（四篇章）                                             */
/* ------------------------------------------------------------------ */
{
  const { context, page } = await newPage();
  await page.goto(`${BASE}/tasks`, { waitUntil: 'networkidle' });
  await page.locator('.module-head h2').first().waitFor();
  check((await page.locator('.case-card').count()) === 12, '场景任务页展示 12 张案例卡片');
  check((await page.locator('.module-head').count()) === 4, '场景任务页按四个篇章分组');
  check((await page.locator('.chapter-card').count()) === 4, '四篇章总览有 4 张卡片');
  const titles = (await page.locator('.module-head h2').allInnerTexts()).map((t) => t.trim());
  check(titles.some((t) => t.includes('合并篇')), '篇章一：事故现场 · 合并篇');
  check(titles.some((t) => t.includes('回滚篇')), '篇章二：事故现场 · 回滚篇');
  check(titles.some((t) => t.includes('重置篇')), '篇章三：事故现场 · 重置篇');
  check(titles.some((t) => t.includes('强制推送篇')), '篇章四：事故现场 · 强制推送篇');
  const codes = (await page.locator('.case-code').allInnerTexts()).map((t) => t.trim());
  for (const code of ['M1', 'M2', 'M3', 'R1', 'R2', 'R3', 'S1', 'S2', 'S3', 'F1', 'F2', 'F3']) {
    check(codes.includes(code), `案例编号 ${code} 出现在场景任务页`);
  }
  const statText = (await page.locator('.learn-head-side').innerText()).replace(/\s+/g, ' ');
  check(statText.includes('12'), '页头统计显示 12 起事故案例');
  await shot(page, 'tasks-four-modules', true);

  // 锚点跳转到重置篇卡片
  await page.locator('#module-reset .case-title a').first().click();
  await page.waitForURL(/\/cases\/s1/);
  check((await page.locator('.crumb').innerText()).includes('重置篇'), '从重置篇进入 S1，面包屑显示「事故现场 · 重置篇」');
  check((await page.locator('.case-tab').count()) === 3, '案例页顶部只显示本篇章的 3 个案例标签');
  await context.close();
}

/* ------------------------------------------------------------------ */
/* 2. 逐案通关                                                         */
/* ------------------------------------------------------------------ */
for (const item of CASES) {
  const { context, page } = await newPage();
  await page.goto(`${BASE}/cases/${item.id}`, { waitUntil: 'networkidle' });
  await page.locator('.decision-option').first().waitFor();
  const optionCount = await page.locator('.decision-option').count();
  check(optionCount === 3 || optionCount === 4, `${item.code} 开场判断有 ${optionCount} 个选项`);

  const decided = await page.locator('.decision-option', { hasText: item.decision }).count();
  check(decided === 1, `${item.code} 找到正确判断选项`);
  await answerDecision(page, item.decision);
  await page.locator('#git-terminal-input').waitFor();

  for (const cmd of item.steps) {
    await run(page, cmd);
  }

  const reportVisible = await page
    .locator('.report-hero')
    .waitFor({ state: 'visible', timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  check(reportVisible, `${item.code} 推荐解法通关并弹出复盘`);
  if (reportVisible) {
    await page.locator('.modal-foot .btn-ghost').click();
    await page.locator('.modal-panel').waitFor({ state: 'detached' });
    const passed = await page.locator('.goal-item.is-pass').count();
    check(passed === item.goals, `${item.code} 验收目标全部达成（${passed} / ${item.goals}）`);
    const onBadges = await page.locator('.mini-badge.is-on').count();
    check(onBadges === 4, `${item.code} 四枚徽章全部点亮（零越界 / 干净解法 / 判断准确）`);
    if (item.shot) await shot(page, item.shot, true);
  }
  await context.close();
}

/* ------------------------------------------------------------------ */
/* 3. 强推篇的关键交互：裸 --force 被策略拒绝 + stale info             */
/* ------------------------------------------------------------------ */
{
  const { context, page } = await newPage();
  await page.goto(`${BASE}/cases/f1`, { waitUntil: 'networkidle' });
  await answerDecision(page, CASES.find((c) => c.id === 'f1').decision);
  await run(page, 'git reset --soft HEAD~2');
  await run(page, 'git commit -m "fix: 搜索参数空值与排序"');
  await run(page, 'git push --force origin feat/search-rewrite');
  const bannerAppeared = await page
    .locator('.banner-violation')
    .waitFor({ state: 'visible', timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  check(bannerAppeared, 'F1 裸 --force 被仓库策略拒绝并出现越界横幅');
  check((await page.locator('.mini-badge.is-on').count()) === 1, '越界后只剩「判断准确」徽章点亮，仍可继续修复');
  await shot(page, 'f1-violation');
  await context.close();
}
{
  const { context, page } = await newPage();
  await page.goto(`${BASE}/cases/f2`, { waitUntil: 'networkidle' });
  await answerDecision(page, CASES.find((c) => c.id === 'f2').decision);
  await run(page, 'git push --force-with-lease origin feat/order-import');
  const output = await page.locator('.terminal-output').innerText();
  check(output.includes('stale info') && output.includes('4b9e1f7'), 'F2 --force-with-lease 输出 stale info 并指出远端实际 4b9e1f7');
  await run(page, 'git fetch origin');
  await run(page, 'git merge origin/feat/order-import');
  await run(page, 'git push origin feat/order-import');
  const reportVisible = await page
    .locator('.report-hero')
    .waitFor({ state: 'visible', timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  check(reportVisible, 'F2 就算先试了 --force-with-lease 被 stale info 拦下，也能按「fetch → merge → 普通推送」通关');
  await context.close();
}

/* ------------------------------------------------------------------ */
/* 4. 跨篇章的「下一案」：R3 → S1                                       */
/* ------------------------------------------------------------------ */
{
  const { context, page } = await newPage();
  await page.goto(`${BASE}/cases/r3`, { waitUntil: 'networkidle' });
  await answerDecision(page, CASES.find((c) => c.id === 'r3').decision);
  for (const cmd of CASES.find((c) => c.id === 'r3').steps) await run(page, cmd);
  await page.locator('.report-hero').waitFor({ state: 'visible' });
  const nextText = await page.locator('.modal-foot .btn-primary').innerText();
  check(nextText.includes('重置篇') && nextText.includes('S1'), `R3 复盘的下一案按钮跨篇章指向「${nextText.trim()}」`);
  await page.locator('.modal-foot .btn-primary').click();
  await page.waitForURL(/\/cases\/s1/);
  await page.locator('.decision-option').first().waitFor({ state: 'visible' });
  check((await page.locator('.decision-option').count()) === 3, '跳到 S1 后正常弹出开场判断（3 个选项）');
  await context.close();
}

/* ------------------------------------------------------------------ */
/* 5. 首页与移动端                                                     */
/* ------------------------------------------------------------------ */
{
  const { context, page } = await newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.locator('.chapter-grid .chapter-card').first().waitFor();
  check((await page.locator('.chapter-card').count()) === 4, '首页预览四个篇章');
  const homeText = await page.locator('#cases').innerText();
  check(homeText.includes('四个篇章') && homeText.includes('十二起事故'), '首页场景任务区文案更新为四篇章 12 案');
  await shot(page, 'home-four-chapters', true);
  await context.close();
}
{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(`${BASE}/tasks`, { waitUntil: 'networkidle' });
  await page.locator('.case-card').first().waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, '移动端场景任务页无横向溢出');
  await shot(page, 'tasks-mobile', true);
  await page.goto(`${BASE}/cases/f2`, { waitUntil: 'networkidle' });
  await page.locator('.decision-option').first().waitFor();
  const overflowCase = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflowCase, '移动端 F2 案例页无横向溢出');
  await context.close();
}

console.log('\nconsole errors:', errors.length ? errors : 'none');
console.log(`result: ${failures.length === 0 ? 'ALL PASS' : `${failures.length} FAILED`}`);
if (errors.length || failures.length) process.exitCode = 1;
await browser.close();
