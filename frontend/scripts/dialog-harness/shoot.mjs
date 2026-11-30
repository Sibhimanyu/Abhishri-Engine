import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
const out = process.argv[2];
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/dialog-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => existsSync(p));
const browser = await chromium.launch({ executablePath });
for (const [name, w, h, qs] of [['confirm-desktop-dark', 1280, 800, '?dark=1'], ['ask-phone-light', 390, 844, '?k=ask'], ['confirm-phone-dark', 390, 844, '?dark=1']]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(base + qs); await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${name}.png` }); await page.close();
}
await browser.close(); await server.close();
