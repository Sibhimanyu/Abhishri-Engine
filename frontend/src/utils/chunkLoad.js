// A lazily loaded screen's code failed to download. With every page revalidated and older
// releases' files kept on the site (firebase.json, scripts/release-assets), this means the network
// failed (offline, captive wifi), not that the app changed underneath. Each engine words it
// differently:
//   Safari/WebKit  "Importing a module script failed."  /  "'text/html' is not a valid JavaScript MIME type."
//   Chromium       "Failed to fetch dynamically imported module: <url>"
//   Firefox        "error loading dynamically imported module"  /  "'text/html' is a disallowed MIME type"
//   webpack-style  "ChunkLoadError" / "Loading chunk 12 failed"
const CHUNK_LOAD_PATTERN = new RegExp([
  'dynamically imported module',
  'importing a module script failed',
  'not a valid JavaScript MIME type',
  'disallowed MIME type',
  'Failed to load module script',
  'ChunkLoadError',
  'Loading (CSS )?chunk',
  'Unable to preload CSS',
].join('|'), 'i');

export function isChunkLoadError(error) {
  if (!error) return false;
  const text = `${error.name || ''} ${error.message || error}`;
  return CHUNK_LOAD_PATTERN.test(text);
}
