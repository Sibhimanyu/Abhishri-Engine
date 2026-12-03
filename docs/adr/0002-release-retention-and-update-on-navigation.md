# Keep the last 5 releases' files; move to a new release on the next navigation

After a deploy, tabs (and the iOS app) still running the previous release asked for files the new
deploy had removed and showed "couldn't load". An automatic reload on that error hid the cause and
could throw away what someone was typing. Decided: each deploy re-uploads the files of the last 5
releases (`frontend/scripts/release-assets`, `KEEP_RELEASES = 5`), so an old tab keeps working; and
the app checks `/version.json` on navigation (at most every 5 minutes) and loads the new release the
next time the person changes screen (`frontend/src/utils/appUpdate.js`).

## Consequences

- Deploys must go through the hosting predeploy (`npm run build:release`), or old tabs break again.
- An old release stays in use until its user navigates; five deploys later its files are gone.
- No reload-on-error: a "couldn't load" now means a real fault, not a deploy.
