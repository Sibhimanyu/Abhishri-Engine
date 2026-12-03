// Screenshots the "numbers that need fixing" views with sample data.
// Run from frontend/: node scripts/phone-issues-harness/shoot.mjs <outDir>
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const out = process.argv[2];
const dir = 'scripts/phone-issues-harness';
const data = path.resolve(`${dir}/dataStub.js`);
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  resolve: { alias: [{ find: /^.*\/context\/AuthContext$/, replacement: path.resolve(`${dir}/authStub.jsx`) },
    { find: /^firebase\/(firestore|functions|database|storage)$/, replacement: data }, { find: /^.*\/utils\/firestoreRead$/, replacement: data },
    { find: /^\.\.\/firebase$/, replacement: data }] } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/${dir}/index.html`;
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const shots = [
  ['students-390', 390, 844, '', true], ['students-1440-dark', 1440, 900, '&dark=1', true],
  ['students-1440-banner', 1440, 900, '', false], ['students-teacher-390', 390, 844, '&role=teacher', false],
  ['staff-390', 390, 844, '&view=staff', false], ['staff-1440-dark', 1440, 900, '&view=staff&dark=1', false],
];
for (const [name, w, h, extra, open] of shots) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => console.log('pageerror', e.message));
  await page.goto(`${base}?x=1${extra}`);
  await page.waitForTimeout(1000);
  if (open) { await page.getByRole('button', { name: 'Show them' }).click(); await page.waitForTimeout(200); }
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
}
await browser.close(); await server.close();
