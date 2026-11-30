// A session left open across a deploy asks for a hashed chunk the new release deleted.
// Each engine words that failure differently, so match them all:
//   Safari/WebKit  "Importing a module script failed."  /  "'text/html' is not a valid JavaScript MIME type."
//                  (the second is what Firebase Hosting's SPA rewrite produces: index.html served for the missing .js)
//   Chromium       "Failed to fetch dynamically imported module: <url>"
//   Firefox        "error loading dynamically imported module"  /  "'text/html' is a disallowed MIME type"
//   webpack-style  "ChunkLoadError" / "Loading chunk 12 failed"
const STALE_CHUNK_PATTERN = new RegExp([
  'dynamically imported module',
  'importing a module script failed',
  'not a valid JavaScript MIME type',
  'disallowed MIME type',
  'Failed to load module script',
  'ChunkLoadError',
  'Loading (CSS )?chunk',
  'Unable to preload CSS',
].join('|'), 'i');

export function isStaleChunkError(error) {
  if (!error) return false;
  const text = `${error.name || ''} ${error.message || error}`;
  return STALE_CHUNK_PATTERN.test(text);
}

const KEY = 'staleChunkReloadAt';
export const RELOAD_COOLDOWN_MS = 30000;

/**
 * Reload the page to pick up the new release, but only once per cooldown window so a chunk that
 * is genuinely missing can't cause a reload loop. Returns true if a reload was started.
 */
export function reloadOnceForStaleChunk({ now = Date.now(), storage = globalThis.sessionStorage, reload = () => window.location.reload() } = {}) {
  let last = 0;
  try { last = Number(storage?.getItem(KEY)) || 0; } catch { /* storage blocked: treat as never reloaded */ }
  if (last && now - last < RELOAD_COOLDOWN_MS) return false;
  try { storage?.setItem(KEY, String(now)); } catch { return false; /* can't guard against a loop, so don't reload */ }
  reload();
  return true;
}

/** Vite fires this when a lazy chunk (or its CSS/modulepreload deps) fails to load. */
export function installStaleChunkReload(target = window) {
  target.addEventListener('vite:preloadError', (event) => {
    if (reloadOnceForStaleChunk()) event.preventDefault();
  });
}
