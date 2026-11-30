// Regression loop for "Something went wrong" after a redeploy: a tab left open across a deploy
// asks for a lazy chunk that no longer exists. Builds a tiny harness (real ErrorBoundary + a
// React.lazy route), serves it, deletes the lazy chunk, clicks, and records the browser's exact
// error message and which screen the user sees. Runs in WebKit (Safari), Chromium and Firefox if installed.
// Expected: first failure auto-reloads once; a second failure shows the "new version" screen.
// Run: node scripts/stale-chunk-check.mjs   (exit 1 on failure). Install: npx playwright-core install webkit chromium
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium, webkit, firefox } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'stale-chunk-'));
await build({ root: join(here, 'stale-chunk-harness'), configFile: false, logLevel: 'error', plugins: [react()],
  build: { outDir, emptyOutDir: true } });
const lazyFile = readdirSync(join(outDir, 'assets')).find(f => f.endsWith('.js') && readFileSync(join(outDir, 'assets', f), 'utf8').includes('LAZY_ROUTE_MARKER'));
const lazyPath = `/assets/${lazyFile}`;

// mode 'spa' = host rewrites unknown paths to index.html (Firebase Hosting does this: 200 + text/html);
// mode '404' = plain 404.
let mode = 'spa'; let deleted = false;
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
const server = createServer((req, res) => {
  const p = req.url.split('?')[0];
  const file = join(outDir, p === '/' ? 'index.html' : p);
  const gone = deleted && p === lazyPath;
  if (!gone && existsSync(file)) {
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    return res.end(readFileSync(file));
  }
  if (mode === 'spa') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(readFileSync(join(outDir, 'index.html'))); }
  res.writeHead(404); res.end('not found');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const cache = `${homedir()}/Library/Caches/ms-playwright`;
const chromePath = [process.env.CHROMIUM_PATH, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
let failed = false;
for (const [name, type] of [['webkit', webkit], ['chromium', chromium], ['firefox', firefox]]) {
  let browser;
  try { browser = await type.launch(name === 'chromium' ? { executablePath: chromePath } : {}); } catch { console.log(`SKIP ${name}: browser not installed`); continue; }
  for (const m of ['spa', '404']) {
    mode = m; deleted = false;
    const page = await browser.newPage();
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.goto(url);
    await page.locator('#open').waitFor();
    deleted = true; // the "deploy" happens while the tab is open
    let navigations = 0;
    page.on('framenavigated', f => { if (f === page.mainFrame()) navigations++; });
    await page.locator('#open').click();
    await page.waitForTimeout(1500); // give an auto-reload time to happen
    const afterFirst = await page.locator('body').innerText();
    const reloaded = navigations > 0;
    if (reloaded) { await page.locator('#open').waitFor(); await page.locator('#open').click(); await page.waitForTimeout(800); }
    const finalText = await page.locator('body').innerText();
    const msg = errors.map(e => e.match(/ErrorBoundary caught:\s*(.*)/)?.[1]).find(Boolean) || '(none logged)';
    const ok = reloaded && /new version of the app/i.test(finalText);
    if (!ok) failed = true;
    const screen = (reloaded ? finalText : afterFirst).split('\n').filter(Boolean).slice(1, 2).join(' ');
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}/${m}: message=${JSON.stringify(msg)} autoReload=${reloaded} screen=${JSON.stringify(screen)}`);
    await page.close();
  }
  await browser.close();
}
server.close(); rmSync(outDir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
