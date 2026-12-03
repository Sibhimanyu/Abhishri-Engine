// Keeps a person's sign-in accounts in step with their staff record (the staff record is the
// person: shared/person.mjs). Takes sign-in away when Arattai sign-in is switched off, they are
// marked as left, or the record is deleted (decided in ./staffAccess.js); otherwise copies the
// record's role and id onto their accounts (decided in shared/person.mjs planAccountSync).
// This only reads the access docs and runs the actions. Errors are not swallowed: a failed action fails
// the run, so it shows in the function logs.
const admin = require("firebase-admin");
const logger = require("firebase-functions/logger");
const {onDocumentWritten} = require("firebase-functions/v2/firestore");
const {planAccessRemoval, removalReason, teacherUid} = require("./staffAccess");

const readAccess = async (id) => {
  if (!id) return null;
  const snap = await admin.firestore().collection("allowed_users").doc(id).get();
  return snap.exists ? {id, data: snap.data()} : null;
};

// Runs one action; an auth user that doesn't exist (never signed in) has nothing to revoke.
async function run(action) {
  const auth = admin.auth();
  try {
    switch (action.type) {
      case "deleteAccess":
        await admin.firestore().collection("allowed_users").doc(action.id).delete();
        return;
      case "setAccess": {
        const ref = admin.firestore().collection("allowed_users").doc(action.id);
        const now = admin.firestore.FieldValue.serverTimestamp();
        // create() fails if someone made the account in between, rather than overwriting it.
        if (action.create) await ref.create({...action.data, createdAt: now, updatedAt: now});
        else await ref.update({...action.data, updatedAt: now});
        return;
      }
      case "conflict":
        logger.warn("Staff access: this email's account belongs to another staff record; left alone", {id: action.id, staffId: action.staffId});
        return;
      case "revokeSessions":
        await auth.revokeRefreshTokens(action.uid);
        return;
      case "disableUser":
        await auth.updateUser(action.uid, {disabled: true});
        return;
      case "skipAdmin":
        logger.warn("Staff access: an admin's own access is never removed here; kept", {id: action.id, reason: action.reason});
        return;
      default:
        throw new Error(`unknown action ${action.type}`);
    }
  } catch (err) {
    if (action.uid && err?.code === "auth/user-not-found") return;
    throw err;
  }
}

const revokeStaffAccess = onDocumentWritten("staff/{staffId}", async (event) => {
  const {staffId} = event.params;
  const before = event.data?.before?.exists ? event.data.before.data() : null;
  const after = event.data?.after?.exists ? event.data.after.data() : null;

  const reason = removalReason(before, after);
  if (reason) {
    const email = String(after?.email || "").trim().toLowerCase();
    const [teacher, ownAccess] = await Promise.all([
      readAccess(teacherUid(staffId)),
      reason === "left" ? readAccess(email) : null,
    ]);
    const actions = planAccessRemoval({staffId, before, after, teacherAccount: teacher?.data || null, ownAccess});
    for (const action of actions) await run(action);
    logger.info("Staff access removed", {staffId, reason, actions: actions.map((a) => a.type)});
    if (reason !== "signInOff") return;
  }

  // Copy the record's role and id onto the person's accounts (and make or remove the email
  // account when the record says so).
  const {accountsFor, planAccountSync} = await import("../shared/person.mjs");
  const ids = [...new Set([...(before ? accountsFor(staffId, before) : []), ...(after ? accountsFor(staffId, after) : [])])];
  const read = await Promise.all(ids.map(readAccess));
  const accounts = Object.fromEntries(ids.map((id, i) => [id, read[i]?.data || null]));
  // A code account removed just above is gone.
  if (reason) accounts[teacherUid(staffId)] = null;
  const actions = planAccountSync({staffId, before, after, accounts});
  for (const action of actions) await run(action);
  if (actions.length) logger.info("Staff access synced", {staffId, actions: actions.map((a) => `${a.type} ${a.id}`)});
});

module.exports = {revokeStaffAccess};
