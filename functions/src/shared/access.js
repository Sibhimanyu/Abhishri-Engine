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

// The caller's account: { id, data } from allowed_users/{uid}, else allowed_users/{email}; or null.
async function loadAccount(auth) {
  if (isPhoneSession(auth)) return null;
  const db = admin.firestore();
  const byUid = await db.collection("allowed_users").doc(auth.uid).get();
  if (byUid.exists) return {id: auth.uid, data: byUid.data()};
  const email = verifiedEmail(auth);
  if (!email) return null;
  const byEmail = await db.collection("allowed_users").doc(email).get();
  return byEmail.exists ? {id: email, data: byEmail.data()} : null;
}

// The person behind an account id (shared/person.mjs personOf): reads the account and the staff
// records it may belong to, and lets the module decide. `account` may be passed when already read.
// Returns { staffId, email, role, isAdmin, name, phone } or null.
async function loadPersonFor(accountId, account) {
  const db = admin.firestore();
  let data = account;
  if (data === undefined) {
    const snap = await db.collection("allowed_users").doc(String(accountId)).get();
    data = snap.exists ? snap.data() : null;
  }
  if (!data) return null;
  const {staffLookup, personOf} = await import("./person.mjs");
  const {ids, email} = staffLookup({accountId, account: data});
  const [byId, byEmail] = await Promise.all([
    Promise.all(ids.map((id) => db.collection("staff").doc(id).get())),
    email ? db.collection("staff").where("email", "==", email).limit(2).get() : null,
  ]);
  const staffById = {};
  byId.forEach((snap, i) => {
    if (snap.exists) staffById[ids[i]] = snap.data();
  });
  (byEmail?.docs || []).forEach((d) => {
    staffById[d.id] = d.data();
  });
  return personOf({accountId, account: data, staffById});
}

// The signed-in person (see loadPersonFor), or null.
async function loadPerson(auth) {
  if (!auth) return null;
  const account = await loadAccount(auth);
  return account ? loadPersonFor(account.id, account.data) : null;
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
 * Returns { isAdmin, role, email, staffId, can(module, action) } for the caller, or null if they
 * have no access record. staffId is their staff record's id (shared/person.mjs), or null.
 */
async function resolveAccess(auth) {
  if (!auth) return null;
  const account = await loadAccount(auth);
  if (!account) return null;
  const user = account.data;
  const role = user.role || "staff";
  const isAdmin = user.isAdmin === true || role === "admin";
  const [group, person] = await Promise.all([
    admin.firestore().collection("permission_groups").doc(role).get(),
    loadPersonFor(account.id, user),
  ]);
  const groupPerms = group.exists ? (group.data().permissions || {}) : null;
  const can = (module, action) => {
    if (isAdmin) return true;
    if (user.permissions?.[module]?.[action] === true) return true;
    return groupPerms?.[module]?.[action] === true;
  };
  return {isAdmin, role, email: verifiedEmail(auth) || null, staffId: person?.staffId || null, can};
}

module.exports = {resolveAccess, verifiedEmail, loadPerson, loadPersonFor};
