// How a running app moves to a newer release.
//
// The app is a single page: once loaded, moving between screens never fetches a new start page,
// so a tab (or the iOS app) can run an old release for days. On navigation, at most every few
// minutes, compare this build's id with /version.json (never cached). Once a newer release is
// live, the next navigation loads the page fresh instead of switching screens in place: the
// person is leaving the screen anyway, so nothing they were typing is lost.
//
// Old releases' files stay on the site for a few deploys (scripts/release-assets), so an old tab
// keeps working until that happens; this is how it catches up, not a recovery from a failure.

export const CHECK_GAP_MS = 5 * 60 * 1000;

export function createUpdateCheck({ runningId, fetchLiveId, now = Date.now }) {
  let checkedAt = -Infinity;
  let newer = false;
  return {
    async onNavigate() {
      if (!runningId) return false;
      if (newer) return true;
      if (now() - checkedAt < CHECK_GAP_MS) return false;
      checkedAt = now();
      try {
        const live = await fetchLiveId();
        newer = Boolean(live) && live !== runningId;
      } catch {
        newer = false;
      }
      return newer;
    },
  };
}

export const appUpdate = createUpdateCheck({
  runningId: import.meta.env.VITE_BUILD_ID,
  fetchLiveId: async () => {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok || !/json/.test(res.headers.get('content-type') || '')) return null;
    return (await res.json()).id;
  },
});
