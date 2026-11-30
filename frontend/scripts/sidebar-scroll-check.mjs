// Regression loop: at desktop viewports, wheel-scroll over the sidebar and assert that
// "Report a problem" and "Sign Out" end up fully inside the viewport.
// Run: node scripts/sidebar-scroll-check.mjs   (exit 1 on failure)
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';

const sizes = [[1694, 816], [1280, 700], [1280, 560]];
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = `http://127.0.0.1:${server.config.server.port ?? server.httpServer.address().port}/scripts/sidebar-harness/index.html`;
// Any local Chromium works; override with CHROMIUM_PATH, else fall back to Playwright's cache or system Chrome.
const cache = `${homedir()}/Library/Caches/ms-playwright`;
const executablePath = [process.env.CHROMIUM_PATH,
  ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium-')).map(d => `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`) : []),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
let failed = false;
for (const [width, height] of sizes) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url);
  await page.getByText('Sign Out').waitFor();
  await page.mouse.move(100, height / 2);
  await page.mouse.wheel(0, 5000);
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const box = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.includes(t)).getBoundingClientRect();
    return { reportBottom: box('Report a problem').bottom, signOutBottom: box('Sign Out').bottom, signOutTop: box('Sign Out').top, vh: innerHeight };
  });
  const ok = r.signOutBottom <= r.vh && r.signOutTop >= 0 && r.reportBottom <= r.vh;
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${width}x${height} after scroll: report.bottom=${Math.round(r.reportBottom)} signOut.bottom=${Math.round(r.signOutBottom)} viewport=${r.vh}`);
  await page.close();
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
