const admin = require("firebase-admin");

/**
 * The caller's email, lowercased, or "" unless the account has proven it owns the inbox.
 * Anyone can create an unverified email/password account for any address through the
 * public API, so an unverified email must never unlock the allowed_users record keyed by
 * it (same rule as authEmail() in firestore.rules). Google accounts are always verified;
 * password accounts become verified by setting their password from the emailed link.
 */
function verifiedEmail(auth) {
  const email = auth?.token?.email;
  if (isPhoneSession(auth)) return "";
  return email && auth.token.email_verified === true ? String(email).toLowerCase() : "";
}

/**
 * Phone sign-in is for parents only; a phone session never counts as staff. The same goes
 * for the Arattai mini app's custom-token sessions (see functions/src/arattai/miniapp.js).
 */
function isPhoneSession(auth) {
  const t = auth?.token;
  return t?.firebase?.sign_in_provider === "phone"
    || (t?.firebase?.sign_in_provider === "custom" && t?.via === "arattai");
}

async function loadUser(auth) {
  if (isPhoneSession(auth)) return null;
  const db = admin.firestore();
  const byUid = await db.collection("allowed_users").doc(auth.uid).get();
  if (byUid.exists) return byUid.data();
  const email = verifiedEmail(auth);
  if (!email) return null;
  const byEmail = await db.collection("allowed_users").doc(email).get();
  return byEmail.exists ? byEmail.data() : null;
}

/**
 * Permission checks for callables, resolved exactly as firestore.rules' getPerm does,
 * because the Admin SDK bypasses those rules and each callable must re-apply them:
 *   admin (isAdmin or role 'admin')  -> everything
 *   otherwise any of: a direct grant on the allowed_users document, or the role's
 *   permission_groups document. A role with no group document gets nothing beyond its
 *   direct grants: there are no built-in defaults (docs/adr/0004-permissions-single-source.md).
 * The user document is allowed_users/{uid}, falling back to allowed_users/{email}.
 *
 * Returns { isAdmin, can(module, action) } for the caller, or null if they have no staff record.
 */
async function resolveAccess(auth) {
  if (!auth) return null;
  const user = await loadUser(auth);
  if (!user) return null;
  const role = user.role || "staff";
  const isAdmin = user.isAdmin === true || role === "admin";
  const group = await admin.firestore().collection("permission_groups").doc(role).get();
  const groupPerms = group.exists ? (group.data().permissions || {}) : null;
  const can = (module, action) => {
    if (isAdmin) return true;
    if (user.permissions?.[module]?.[action] === true) return true;
    return groupPerms?.[module]?.[action] === true;
  };
  return { isAdmin, role, email: verifiedEmail(auth) || null, can };
}

module.exports = { resolveAccess, verifiedEmail };
