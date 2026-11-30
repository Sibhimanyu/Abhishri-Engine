// Screenshots the Settings shell (real layout, stubbed sign-in). Run: node scripts/settings-harness/shoot.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const out = process.argv[2];
const stub = path.resolve('scripts/settings-harness/authStub.jsx');
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  resolve: { alias: [{ find: /^.*\/context\/AuthContext$/, replacement: stub }] } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/settings-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const shots = [
  ['desktop-light', 1440, 900, '/settings/arattai', ''], ['desktop-dark', 1440, 900, '/settings/arattai', '&dark=1'],
  ['desktop-old-url-redirect', 1440, 900, '/settings/users', ''],
  ['phone-menu-light', 390, 844, '/settings', ''], ['phone-menu-dark', 390, 844, '/settings', '&dark=1'],
  ['phone-item-light', 390, 844, '/settings/arattai', ''],
];
for (const [name, w, h, p, extra] of shots) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${base}?path=${p}${extra}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/settings-${name}.png` });
  console.log(name, await page.evaluate(() => document.querySelector('[aria-current=page]')?.textContent));
}
await browser.close(); await server.close();
