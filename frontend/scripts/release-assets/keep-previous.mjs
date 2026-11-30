// Run after `vite build`, before uploading (firebase.json hosting predeploy does both).
// Copies the files of the live site's last few releases into dist/assets so tabs still running an
// older release keep working, and writes dist/releases.json for the next deploy. See retention.mjs.
import { readdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetRefs, planRetention } from './retention.mjs';

const LIVE = (process.env.LIVE_SITE || 'https://abhishri-academy.web.app').replace(/\/$/, '');
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
const assetsDir = path.join(dist, 'assets');

async function get(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return null;
  return res;
}

// First deploy with this script: the live site has no manifest yet, so find its files by
// following references from its start page through every js/css file.
async function crawlLive() {
  const html = await (await get(`${LIVE}/`))?.text();
  if (!html) throw new Error(`Could not read ${LIVE}/`);
  const seen = new Set();
  const queue = [...assetRefs(html)];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (!/\.(js|css)$/.test(f)) continue;
    const res = await get(`${LIVE}/assets/${f}`);
    if (!res) continue;
    for (const ref of assetRefs(await res.text())) if (!seen.has(ref)) queue.push(ref);
  }
  return { releases: [{ id: 'live-before-manifest', at: new Date().toISOString(), files: [...seen].sort() }] };
}

const current = await readdir(assetsDir);
const releaseId = JSON.parse(await readFile(path.join(dist, 'version.json'), 'utf8')).id;
// Before the first manifest exists, the site answers /releases.json with its start page (HTML).
async function liveManifest() {
  const res = await get(`${LIVE}/releases.json`);
  if (!res || !/json/.test(res.headers.get('content-type') || '')) return null;
  return res.json();
}
const previous = (await liveManifest()) ?? await crawlLive();

const { manifest, download } = planRetention({ previous, current, releaseId, at: new Date().toISOString() });

let missing = 0;
await Promise.all(download.map(async (f) => {
  const res = await get(`${LIVE}/assets/${f}`);
  if (!res) { missing++; return; }
  await writeFile(path.join(assetsDir, f), Buffer.from(await res.arrayBuffer()));
}));
// Files the live site no longer has can't be carried; drop them so the manifest stays truthful.
if (missing) {
  const have = new Set(await readdir(assetsDir));
  manifest.releases = manifest.releases.map((r) => ({ ...r, files: r.files.filter((f) => have.has(f)) }));
}
await writeFile(path.join(dist, 'releases.json'), JSON.stringify(manifest, null, 1));
console.log(`release ${releaseId}: kept ${download.length - missing} files from ${manifest.releases.length - 1} earlier release(s)${missing ? `, ${missing} no longer on the live site` : ''}`);
