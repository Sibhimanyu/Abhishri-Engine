// Which build files a deploy must carry forward from earlier releases.
//
// A browser tab (or the iOS app) that was opened before a deploy keeps running the old release and
// loads its code-split pages lazily, by hashed file name. Firebase Hosting replaces the whole site
// on each deploy, so unless the new upload also contains the older releases' files, those tabs
// break the first time they open a page they haven't loaded yet. The live site publishes a
// manifest (/releases.json) of the files of its last few releases; each deploy downloads that,
// re-uploads the files of the releases it keeps, and publishes the updated manifest.

export const KEEP_RELEASES = 5;

const REF = /(?:^|[/"'`(\s])(?:assets\/|\.\/)([\w.-]+-[\w-]{6,}\.(?:js|css|woff2?|png|svg|jpe?g|webp))/g;

/** Hashed build file names (as found in /assets) referenced from an html, js or css text. */
export function assetRefs(text) {
  const out = new Set();
  for (const m of String(text).matchAll(REF)) out.add(m[1]);
  return out;
}

/**
 * previous: the live manifest ({ releases: [{ id, at, files }] }, newest first) or null.
 * current: file names this build produced. Returns the manifest to publish and the files to
 * download from the live site into this build's /assets.
 */
export function planRetention({ previous, current, releaseId, at, keep = KEEP_RELEASES }) {
  const kept = (previous?.releases || []).slice(0, keep - 1);
  const have = new Set(current);
  const download = [...new Set(kept.flatMap((r) => r.files))].filter((f) => !have.has(f));
  return {
    manifest: { releases: [{ id: releaseId, at, files: [...current].sort() }, ...kept] },
    download,
  };
}
