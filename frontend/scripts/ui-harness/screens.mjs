// Screenshots real screens that use the building blocks, with their modals open, at 390 and
// 1440 (light and dark), and reports sideways overflow and modal scrolling.
// Run from frontend/: node scripts/ui-harness/screens.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const out = process.argv[2];
const stub = path.resolve('scripts/ui-harness/authStub.jsx');
const data = path.resolve('scripts/ui-harness/dataStub.js');
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  resolve: { alias: [{ find: /^.*\/context\/AuthContext$/, replacement: stub },
    { find: /^firebase\/(firestore|functions|database)$/, replacement: data }, { find: /^.*\/utils\/firestoreRead$/, replacement: data },
    { find: /^(\.\.?\/)+firebase$/, replacement: data }] } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/ui-harness/screens.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });

const click = (text) => async (page) => { await page.getByRole('button', { name: text }).first().click(); };
const CASES = [
  ['attendance', 'screen=attendance', null],
  ['menu', 'screen=menu', null],
  ['fee-plan-modal', 'screen=fee-plans', click('New Package')],
  ['calendar-day-modal', 'screen=calendar', async (page) => { await page.getByText('15', { exact: true }).first().click(); }],
  ['users-add-modal', 'screen=settings&path=/settings/users-and-roles', click('Add User')],
  ['audit-log', 'screen=settings&path=/settings/audit-log', null],
  ['expense-categories', 'screen=settings&path=/settings/expense-categories', null],
];
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const dark of [false, true]) {
    for (const [name, qs, act] of CASES) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      page.setDefaultTimeout(5000);
      page.on('pageerror', e => console.log('pageerror', name, e.message));
      await page.goto(`${base}?${qs}${dark ? '&dark=1' : ''}`);
      await page.waitForTimeout(700);
      if (act) { try { await act(page); await page.waitForTimeout(400); } catch (e) { console.log(name, 'action failed:', e.message.split('\n')[0]); } }
      const tag = `${name}-${w}-${dark ? 'dark' : 'light'}`;
      const over = await page.evaluate(() => {
        const vw = window.innerWidth;
        const bad = [...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && !el.closest('.scroll-tabs, .overflow-x-auto'); });
        return bad.slice(0, 3).map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
      });
      if (over.length) console.log(tag, 'past the right edge:', over.join(' | '));
      const dlg = page.locator('[role=dialog]');
      if (await dlg.count()) {
        const body = dlg.locator('.overflow-y-auto').first();
        const [sh, ch] = await body.evaluate(el => [el.scrollHeight, el.clientHeight]);
        const box = await dlg.boundingBox();
        console.log(tag, `modal ${Math.round(box.height)}px of ${h}, body ${sh > ch ? 'scrolls' : 'fits'} (${sh}/${ch})`);
      }
      await page.screenshot({ path: `${out}/screen-${tag}.png` });
      await page.close();
    }
  }
}
await browser.close(); await server.close();
