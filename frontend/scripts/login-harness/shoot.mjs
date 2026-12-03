// Screenshots the sign-in screen (stubbed Firebase). Run: node scripts/login-harness/shoot.mjs <outDir>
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
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/login-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
for (const dark of [false, true]) for (const [w, h] of [[1440, 900], [390, 844]]) {
  for (const name of ['email', 'phone', 'code', 'error']) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => console.log('pageerror', e.message));
    await page.goto(`${base}${dark ? '?dark=1' : ''}`);
    await page.waitForTimeout(500);
    if (name === 'error') { await page.locator('input[type=email]').fill('a@b.in'); await page.locator('input[type=password]').fill('x'); await page.getByRole('button', { name: 'Sign in' }).click(); await page.waitForTimeout(800); }
    if (name === 'phone' || name === 'code') { await page.getByRole('button', { name: 'Phone number' }).click(); }
    if (name === 'code') { await page.locator('input[type=tel]').fill('98765 43210'); await page.getByRole('button', { name: 'Send code' }).click(); await page.waitForTimeout(400); await page.locator('input[autocomplete=one-time-code]').fill('123456'); }
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/login-${name}-${w}${dark ? '-dark' : '-light'}.png`, fullPage: true });
    await page.close();
  }
}
await browser.close(); await server.close();
