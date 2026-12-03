// Screenshots the Settings shell (real layout, stubbed sign-in). Run: node scripts/settings-harness/shoot.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const out = process.argv[2];
const stub = path.resolve('scripts/form-harness/authStub.jsx');
const data = path.resolve('scripts/form-harness/dataStub.js');
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  resolve: { alias: [{ find: /^.*\/context\/AuthContext$/, replacement: stub },
    // Sample data for the pages that read Firestore / call functions (see dataStub.js).
    { find: /^firebase\/(firestore|functions|database)$/, replacement: data }, { find: /^.*\/utils\/firestoreRead$/, replacement: data },
    { find: /^\.\.\/firebase$/, replacement: data }] } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/form-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const shots = [['form-390', 390, 844, '', ''], ['form-1440-dark', 1440, 900, '', '&dark=1']];
for (const [name, w, h, p, extra] of shots) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => console.log('pageerror', e.message));
  await page.goto(`${base}?path=${p}${extra}`);
  await page.waitForTimeout(1000);
  const tels = page.locator('input[type=tel]');
  console.log(name, 'phone inputs:', await tels.count());
  await tels.nth(0).fill('09566562440'); await tels.nth(0).blur();
  await tels.nth(1).fill('9842689913, 865502456'); await tels.nth(1).blur();
  await tels.nth(1).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  console.log(' first now:', await tels.nth(0).inputValue());
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close(); await server.close();
