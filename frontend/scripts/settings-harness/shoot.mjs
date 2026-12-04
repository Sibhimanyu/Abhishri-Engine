// Screenshots the Settings shell (real layout, stubbed sign-in). Run: node scripts/settings-harness/shoot.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const out = process.argv[2];
const stub = path.resolve('scripts/settings-harness/authStub.jsx');
const data = path.resolve('scripts/settings-harness/dataStub.js');
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  resolve: { alias: [{ find: /^.*\/context\/AuthContext$/, replacement: stub },
    // Sample data for the pages that read Firestore / call functions (see dataStub.js).
    { find: /^firebase\/(firestore|functions|database)$/, replacement: data }, { find: /^.*\/utils\/firestoreRead$/, replacement: data },
    { find: /^\.\.\/firebase$/, replacement: data }] } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/settings-harness/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const only = process.argv[3]; // optional: shoot only names containing this
const shots = [
  ['users-readonly-1440', 1440, 900, '/settings/users-and-roles', ''], ['users-readonly-390', 390, 844, '/settings/users-and-roles', ''],
  ['users-readonly-1440-dark', 1440, 900, '/settings/users-and-roles', '&dark=1'],
  ['activity-1440-dark', 1440, 900, '/settings/activity-log', '&dark=1'], ['activity-390-light', 390, 844, '/settings/activity-log', ''],
  ['desktop-light', 1440, 900, '/settings/arattai', ''], ['desktop-dark', 1440, 900, '/settings/arattai', '&dark=1'],
  ['desktop-old-url-redirect', 1440, 900, '/settings/users', ''],
  ['phone-landing-light', 390, 844, '/settings', ''], ['desktop-messages-dark', 1440, 900, '/settings/staff-phone-numbers', '&dark=1'], ['phone-messages-dark', 390, 844, '/settings/templates', '&dark=1'],
  ['phone-item-light', 390, 844, '/settings/arattai', ''],
  // Step 2: who gets what, and phone numbers (sample data from dataStub.js)
  ['step2-staff-notifications-off-1440', 1440, 900, '/settings/staff-notifications', ''],
  ['step2-staff-notifications-on-group-1440', 1440, 900, '/settings/staff-notifications', '&on=1&group=1'],
  ['step2-staff-notifications-off-390', 390, 844, '/settings/staff-notifications', ''],
  ['step2-staff-phone-numbers-1440', 1440, 900, '/settings/staff-phone-numbers', ''],
  ['notif-chips-on-1440-dark', 1440, 900, '/settings/staff-phone-numbers', '&on=1&dark=1'],
  ['notif-chips-on-group-390', 390, 844, '/settings/staff-phone-numbers', '&on=1&group=1'],
  ['step2-staff-phone-numbers-390', 390, 844, '/settings/staff-phone-numbers', ''],
  // Every page in its one card, desktop dark.
  ...['users-and-roles', 'attendance-location', 'expense-categories', 'smart-campus-devices', 'staff-notifications', 'staff-phone-numbers',
    'templates', 'arattai', 'whatsapp', 'activity-log'].map(slug => [`page-${slug}-1440-dark`, 1440, 900, `/settings/${slug}`, '&dark=1']),
];
for (const [name, w, h, p, extra] of shots.filter(([n]) => !only || n.includes(only))) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${base}?path=${p}${extra}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${name.startsWith('step2-') ? name : `settings-${name}`}.png`, fullPage: name.startsWith('users-') });
  console.log(name, await page.evaluate(() => document.querySelector('[aria-current=page]')?.textContent));
}
await browser.close(); await server.close();
