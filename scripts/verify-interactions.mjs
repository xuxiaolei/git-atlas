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
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage });
  console.log(`saved ${name}.png`);
}

async function run(page, command) {
  const input = page.locator('#git-terminal-input');
  await input.click();
  await input.fill(command);
  await input.press('Enter');
  await page.waitForTimeout(180);
}

/* ------------------------------------------------------------------ */
/* A. 键盘可用性 / 方案弹窗 / 提示填入 / 清屏 / 重开                    */
/* ------------------------------------------------------------------ */
const page = await newPage();
await page.goto(`${BASE}/cases/m1`, { waitUntil: 'networkidle' });
await page.locator('.decision-option').first().waitFor();

// 初始焦点应在第一个选项；Tab 到 B 后 Enter 选中正确方向
const focusedText = await page.evaluate(() => document.activeElement?.textContent ?? '');
console.log('initial focus:', focusedText.slice(0, 24).replace(/\s+/g, ' '));
await page.keyboard.press('Tab');
await page.keyboard.press('Enter');
await page.locator('.modal-panel').waitFor({ state: 'detached' });
await page.waitForTimeout(150);
const activeId = await page.evaluate(() => document.activeElement?.id ?? '');
console.log('focus after decision:', activeId);
await shot(page, 'case-unlocked');

// 方案对比 + Esc 关闭
await page.locator('.hero-tools .btn-ghost', { hasText: '方案对比' }).click();
await page.locator('.plan-list').waitFor();
await shot(page, 'm1-plan');
await page.keyboard.press('Escape');
await page.locator('.modal-panel').waitFor({ state: 'detached' });

// 展开 L1 / L2 / L3 并填入命令
for (const level of ['L1', 'L2', 'L3']) {
  await page.locator('.hint-reveal', { hasText: level }).click();
  await page.waitForTimeout(120);
}
await page.locator('.hint-panel, .hints-panel').scrollIntoViewIfNeeded();
await shot(page, 'm1-hints-open', true);

const fillButtons = page.locator('.hint-fill');
console.log('hint fill buttons:', await fillButtons.count());
await fillButtons.first().click();
await page.waitForTimeout(200);
console.log('input after fill:', await page.locator('#git-terminal-input').inputValue());
await shot(page, 'm1-hint-filled');

// clear 清屏
await run(page, 'clear');
console.log('lines after clear:', await page.locator('.terminal-output > *').count());

// 重开案例（确认弹窗）
await page.locator('.hero-tools .btn-ghost', { hasText: '重开案例' }).click();
await page.locator('.reset-note').waitFor();
await shot(page, 'm1-reset-modal');
await page.locator('.modal-foot .btn-primary').click();
await page.locator('.decision-option').first().waitFor();
const lockedVisible = await page.locator('#git-terminal-input').count();
console.log('terminal input count after reset (expect 0):', lockedVisible);
await shot(page, 'm1-after-reset');
await page.context().close();

/* ------------------------------------------------------------------ */
/* B. 只保留一边 → pre-push 校验拦截                                   */
/* ------------------------------------------------------------------ */
const guard = await newPage();
await guard.goto(`${BASE}/cases/m1`, { waitUntil: 'networkidle' });
await guard.locator('.decision-option', { hasText: '本地回卷' }).click();
await guard.locator('.modal-panel').waitFor({ state: 'detached' });
await run(guard, 'git reset --hard HEAD^1');
await run(guard, 'git merge feature/gift-card');
await guard.locator('.banner-conflict .banner-btn').click();
await guard.locator('.conflict-option', { hasText: '只保留 main 版本' }).click();
await guard.locator('.conflict-actions .btn-primary').click();
await guard.locator('.modal-panel').waitFor({ state: 'detached' });
await run(guard, 'git commit -m "merge: keep coupon only"');
await run(guard, 'git push origin main');
const guardOutput = await guard.locator('.term-output').last().innerText();
console.log('push guard output:', guardOutput.split('\n')[0]);
console.log('violation banner:', await guard.locator('.banner-violation').count());
await shot(guard, 'm1-push-guard');
await guard.context().close();

/* ------------------------------------------------------------------ */
/* C. M2 直接再 merge：不应通关，且不报错                               */
/* ------------------------------------------------------------------ */
const m2 = await newPage();
await m2.goto(`${BASE}/cases/m2`, { waitUntil: 'networkidle' });
await m2.locator('.decision-option', { hasText: '直接再 merge 一次' }).click();
await m2.locator('.decision-option', { hasText: '先回滚“回滚提交”' }).click();
await m2.locator('.modal-panel').waitFor({ state: 'detached' });
await run(m2, 'git merge feature/auto-refund');
const m2Passed = await m2.locator('.goal-item.is-pass').count();
console.log('M2 passed goals after direct merge (expect 0):', m2Passed);
await shot(m2, 'm2-direct-merge');
await m2.context().close();

await browser.close();

if (errors.length > 0) {
  console.error('CONSOLE ERRORS:\n' + errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('NO CONSOLE ERRORS');
}
