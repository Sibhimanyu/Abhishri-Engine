# Permissions come only from permission_groups; no built-in defaults

A role's permissions were defined four times: the `permission_groups/{role}` document, plus fallback
copies in `firestore.rules` (`defaultPerm`), the web app (`AuthContext` `defaultPermissions`, which also
created missing group documents) and the server (`shared/access.js` `FALLBACK`). The copies could
drift, and a missing document silently granted defaults. Checked live on 2026-12-03 that every role in
use has a group document, then removed the fallbacks: a role with no group document gets nothing
beyond the person's own direct grants. Admins (`isAdmin` or role `admin`) are unaffected.

The rule (admin, else direct grant OR group) is applied in three places that read the same documents:
`firestore.rules` `permFor()`, `functions/src/shared/access.js` `resolveAccess()`, and the web app's
`frontend/src/utils/access.js` `access(userData)`, which screens use instead of reading permissions
themselves.

## Consequences

- Giving someone a new role requires creating its `permission_groups` document first.
- The unused groups (class_teacher, coordinator, receptionist) are kept on purpose.
- `functions/src/auth/permissionsMirror.js` (the RTDB mirror) still has its own `fallbackPerms()` and
  must be brought in line (check).
- The iOS app's `Permissions.swift` has its own defaults (check).
