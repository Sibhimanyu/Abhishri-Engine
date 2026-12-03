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
// Staff onboarding, view and edit at phone and desktop width. Run: node scripts/form-harness/shoot.mjs <outDir>
for (const dark of [false, true]) for (const [w, h] of [[1440, 900], [390, 844]]) {
  for (const name of ['onboarding', 'view', 'edit', 'arattai-edit']) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => console.log('pageerror', e.message));
    await page.goto(`${base}?screen=${name === 'onboarding' ? 'onboarding' : 'profile'}${name === 'arattai-edit' ? '&who=arattai' : ''}${dark ? '&dark=1' : ''}`);
    await page.waitForTimeout(800);
    if (name === 'edit' || name === 'arattai-edit') { await page.getByRole('button', { name: 'Edit Profile' }).click(); await page.waitForTimeout(300); }
    if (name === 'onboarding') { await page.locator('input[type=tel]').first().fill('09566562440'); await page.locator('input[type=tel]').first().blur(); await page.getByRole('checkbox', { name: /^Email/ }).click(); }
    await page.screenshot({ path: `${out}/staff-${name}-${w}${dark ? '-dark' : ''}.png`, fullPage: true });
    await page.close();
  }
}
await browser.close(); await server.close();
