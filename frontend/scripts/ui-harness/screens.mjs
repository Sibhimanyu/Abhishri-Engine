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
  ['activity-log', 'screen=settings&path=/settings/activity-log', null],
  ['expense-categories', 'screen=settings&path=/settings/expense-categories', null],
  ['ledger', 'screen=ledger', null],
  ['ledger-payment-modal', 'screen=ledger', click('Log Payment')],
  ['ledger-payment-cheque', 'screen=ledger', async (page) => { await click('Log Payment')(page); await page.getByLabel('Payment Method').selectOption('Cheque'); }],
  ['ledger-concession-modal', 'screen=ledger', click('Concession')],
  ['ledger-correction-modal', 'screen=ledger', click('Edit transaction')],
  ['ledger-config-modal', 'screen=ledger', click('Config')],
  ['wallets', 'screen=wallets', null],
  ['wallets-statement', 'screen=wallets', async (page) => { await page.getByRole('button', { name: /^(View statement for Lakshmi|Statement)/ }).first().click(); }],
  ['wallets-bill-over-statement', 'screen=wallets', async (page) => { await page.getByRole('button', { name: /^(View statement for Lakshmi.*|Statement)$/ }).nth(1).click().catch(() => page.getByRole('button', { name: /^View statement for Lakshmi/ }).click()); await page.getByRole('button', { name: 'Bill' }).click(); }],
  ['wallets-expense-modal', 'screen=wallets', async (page) => { await page.getByRole('button', { name: /^(Log expense for Lakshmi.*|Expense)$/ }).first().click(); }],
  ['staff-profile', 'screen=staff-profile', null],
  ['staff-profile-edit', 'screen=staff-profile', click('Edit Profile')],
  ['onboarding', 'screen=onboarding', null],
  ['login', 'screen=login', null],
  ['login-teacher', 'screen=login', click('Teacher? Sign in with Arattai')],
].filter(([name]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(name));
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
      const dlg = page.locator('[role=dialog]').last(); // the topmost when modals stack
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
// A form modal with typing in it stays open on a tap outside; a clean one closes.
if (!process.env.ONLY || /ledger/.test(process.env.ONLY)) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}?screen=ledger`); await page.waitForTimeout(700);
  await click('Log Payment')(page); await page.waitForTimeout(200);
  await page.mouse.click(5, 5); await page.waitForTimeout(150);
  console.log('ledger payment: clean modal closes on tap outside:', await page.locator('[role=dialog]').count() === 0);
  await click('Log Payment')(page); await page.waitForTimeout(200);
  await page.getByLabel(/Payment Amount/).fill('4500');
  await page.mouse.click(5, 5); await page.waitForTimeout(150);
  console.log('ledger payment: typed modal stays open on tap outside:', await page.locator('[role=dialog]').count() === 1);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  console.log('ledger payment: Escape closes:', await page.locator('[role=dialog]').count() === 0);
  await page.close();
}
await browser.close(); await server.close();
