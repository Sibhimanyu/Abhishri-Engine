// Screenshots every building block (src/ui) at 390 and 1440, light and dark, plus the Modal.
// Run from frontend/: node scripts/ui-harness/shoot.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
const out = process.argv[2];
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/ui-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const shots = [];
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const dark of [false, true]) {
    const tag = `${w}-${dark ? 'dark' : 'light'}`;
    shots.push([`blocks-${tag}`, w, h, dark ? '?dark=1' : '?', true]);
    shots.push([`modal-form-${tag}`, w, h, `${dark ? '?dark=1&' : '?'}modal=form`, false]);
    shots.push([`modal-long-${tag}`, w, h, `${dark ? '?dark=1&' : '?'}modal=long`, false]);
  }
}
for (const [name, w, h, qs, full] of shots) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => console.log('pageerror', name, e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('console', name, m.text()); });
  await page.goto(base + qs); await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) console.log(name, 'overflows sideways by', overflow, 'px');
  if (name.startsWith('modal-long')) {
    const body = page.locator('[role=dialog] .overflow-y-auto');
    const [sh, ch] = await body.evaluate(el => [el.scrollHeight, el.clientHeight]);
    console.log(name, 'modal body scrolls:', sh > ch, `(${sh} > ${ch})`);
    // Tap outside closes a clean modal; Escape too.
  }
  if (name.startsWith('modal-form')) {
    console.log(name, 'focused:', await page.evaluate(() => document.activeElement?.getAttribute('role')));
    await page.mouse.click(5, 5); await page.waitForTimeout(100);
    console.log(name, 'still open after tap outside (dirty):', await page.locator('[role=dialog]').count() === 1);
  }
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: full });
  await page.close();
}
// Escape closes; focus trap wraps.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + '?modal=form'); await page.waitForTimeout(500);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  console.log('focus stays in modal after 12 Tabs:', await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  console.log('Escape closes:', await page.locator('[role=dialog]').count() === 0);
  await page.goto(base + '?modal=long'); await page.waitForTimeout(500);
  await page.mouse.click(5, 5); await page.waitForTimeout(100);
  console.log('tap outside closes a clean modal:', await page.locator('[role=dialog]').count() === 0);
  await page.close();
}
await browser.close(); await server.close();
