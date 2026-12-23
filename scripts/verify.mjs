import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SHOTS = fileURLToPath(new URL('../.shots/', import.meta.url));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const errors = [];

async function newPage(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
  return page;
}

async function shot(page, name, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(320);
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage });
  console.log(`saved ${name}.png`);
}

async function run(page, command) {
  const input = page.locator('#git-terminal-input');
  await input.waitFor({ state: 'visible' });
  await input.click();
  await input.fill(command);
  await input.press('Enter');
  await page.waitForTimeout(180);
}

async function answerDecision(page, label) {
  const modal = page.locator('.modal-panel');
  await modal.waitFor({ state: 'visible' });
  await page.locator('.decision-option', { hasText: label }).click();
  await modal.waitFor({ state: 'detached' });
}

/* ------------------------------------------------------------------ */
/* 1. 首页（桌面 + 移动端）                                             */
/* ------------------------------------------------------------------ */
const home = await newPage();
await home.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await home.locator('h1').waitFor();
await shot(home, 'home-desktop', true);
await shot(home, 'home-viewport');
await home.context().close();

const mobile = await newPage({ width: 390, height: 844 });
await mobile.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await mobile.locator('h1').waitFor();
await shot(mobile, 'home-mobile', true);
await mobile.context().close();

/* ------------------------------------------------------------------ */
/* 2. M1：坏合并已提交                                                 */
/* ------------------------------------------------------------------ */
const m1 = await newPage();
await m1.goto(`${BASE}/cases/m1`, { waitUntil: 'networkidle' });
await m1.locator('.decision-option').first().waitFor();
await shot(m1, 'm1-decision');

// 先故意选错一次，验证错误反馈
await m1.locator('.decision-option', { hasText: '先 revert 回滚这次合并' }).click();
await m1.locator('.decision-feedback.is-wrong').waitFor();
await shot(m1, 'm1-decision-wrong');

await answerDecision(m1, '本地回卷');
await m1.locator('#git-terminal-input').waitFor();

await run(m1, 'git status');
await run(m1, 'git reset --hard HEAD^1');
await run(m1, 'git merge feature/gift-card');
await m1.locator('.banner-conflict').waitFor();
await shot(m1, 'm1-conflict');

await m1.locator('.banner-conflict .banner-btn').click();
await m1.locator('.conflict-option').first().waitFor();
await shot(m1, 'm1-conflict-modal');
await m1.locator('.conflict-option.is-merged').click();
await shot(m1, 'm1-conflict-modal-selected');
await m1.locator('.conflict-actions .btn-primary').click();
await m1.locator('.modal-panel').waitFor({ state: 'detached' });

await run(m1, 'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"');
await run(m1, 'git push origin main');
await m1.locator('.report-hero').waitFor();
await shot(m1, 'm1-report');
await m1.locator('.modal-foot .btn-ghost').click();
await m1.locator('.modal-panel').waitFor({ state: 'detached' });
await shot(m1, 'm1-solved', true);

// 刷新后会话恢复
await m1.reload({ waitUntil: 'networkidle' });
await m1.locator('.goal-item.is-pass').first().waitFor();
const restoredPassed = await m1.locator('.goal-item.is-pass').count();
console.log(`M1 restored passed goals: ${restoredPassed}`);
await m1.context().close();

/* ------------------------------------------------------------------ */
/* 3. M1 违规路径：强推受保护分支                                       */
/* ------------------------------------------------------------------ */
const violate = await newPage();
await violate.goto(`${BASE}/cases/m1`, { waitUntil: 'networkidle' });
await answerDecision(violate, '本地回卷');
await run(violate, 'git push --force origin main');
await violate.locator('.banner-violation').waitFor();
await shot(violate, 'm1-violation');
console.log('violation text:', (await violate.locator('.banner-violation').innerText()).replace(/\n/g, ' | '));
await violate.context().close();

/* ------------------------------------------------------------------ */
/* 4. M2：误合已推送                                                   */
/* ------------------------------------------------------------------ */
const m2 = await newPage();
await m2.goto(`${BASE}/cases/m2`, { waitUntil: 'networkidle' });
await m2.locator('.decision-option').first().waitFor();
await shot(m2, 'm2-initial', true);
await answerDecision(m2, '先回滚“回滚提交”');
await run(m2, 'git revert HEAD');
await run(m2, 'git merge feature/auto-refund');
await run(m2, 'git push origin main');
await m2.locator('.report-hero').waitFor();
await shot(m2, 'm2-report');
console.log('M2 report title:', await m2.locator('.modal-title').innerText());
await m2.context().close();

/* ------------------------------------------------------------------ */
/* 5. M3：fast-forward 发布撤回                                        */
/* ------------------------------------------------------------------ */
const m3 = await newPage();
await m3.goto(`${BASE}/cases/m3`, { waitUntil: 'networkidle' });
await m3.locator('.decision-option').first().waitFor();
await answerDecision(m3, '从新到旧');
await run(m3, 'git revert --no-commit HEAD HEAD~1 HEAD~2');
await run(m3, 'git commit -m "revert: 撤回礼品包装发布"');
await run(m3, 'git push origin main');
await m3.locator('.report-hero').waitFor();
await shot(m3, 'm3-report');
console.log('M3 report title:', await m3.locator('.modal-title').innerText());
await m3.context().close();

/* ------------------------------------------------------------------ */
/* 6. 移动端事故现场                                                   */
/* ------------------------------------------------------------------ */
const m1m = await newPage({ width: 390, height: 844 });
await m1m.goto(`${BASE}/cases/m1`, { waitUntil: 'networkidle' });
await m1m.locator('.decision-option').first().waitFor();
await shot(m1m, 'm1-mobile-decision');
await answerDecision(m1m, '本地回卷');
await shot(m1m, 'm1-mobile-workspace', true);
await m1m.context().close();

/* ------------------------------------------------------------------ */
/* 7. 404                                                              */
/* ------------------------------------------------------------------ */
const nf = await newPage();
await nf.goto(`${BASE}/cases/nope`, { waitUntil: 'networkidle' });
await nf.locator('.not-found h1').waitFor();
await shot(nf, 'not-found');
await nf.context().close();

await browser.close();

if (errors.length > 0) {
  console.error('CONSOLE ERRORS:\n' + errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('NO CONSOLE ERRORS');
}
