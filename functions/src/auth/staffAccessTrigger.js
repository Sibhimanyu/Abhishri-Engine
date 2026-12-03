// Takes sign-in away on the server when a staff record changes: Arattai sign-in switched off,
// marked as left, or the record deleted. What to do is decided in ./staffAccess.js; this only
// reads the access docs and runs the actions. Errors are not swallowed: a failed action fails
// the run, so it shows in the function logs.
const admin = require("firebase-admin");
const logger = require("firebase-functions/logger");
const {onDocumentWritten} = require("firebase-functions/v2/firestore");
const {planAccessRemoval, planRoleSync, removalReason, teacherUid} = require("./staffAccess");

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
      case "setRole":
        await admin.firestore().collection("allowed_users").doc(action.id).update({role: action.role});
        return;
      case "revokeSessions":
        await auth.revokeRefreshTokens(action.uid);
        return;
      case "disableUser":
        await auth.updateUser(action.uid, {disabled: true});
        return;
      case "skipAdmin":
        logger.warn("Staff access: an admin was marked as left; their own access was kept", {id: action.id});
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
  if (!reason) {
    // Not a removal: when the Arattai role (appRole) changed, move an existing account to it.
    if (!after || before?.appRole === after.appRole) return;
    const {arattaiRoleFor} = await import("../shared/signInRules.mjs");
    const teacher = await readAccess(teacherUid(staffId));
    const actions = planRoleSync({staffId, after, teacherAccount: teacher?.data || null, arattaiRoleFor});
    for (const action of actions) await run(action);
    if (actions.length) logger.info("Staff access: Arattai role changed", {staffId, role: actions[0].role});
    return;
  }

  const email = String(after?.email || "").trim().toLowerCase();
  const [teacher, ownAccess] = await Promise.all([
    readAccess(teacherUid(staffId)),
    reason === "left" ? readAccess(email) : null,
  ]);
  const actions = planAccessRemoval({staffId, before, after, teacherAccount: teacher?.data || null, ownAccess});
  for (const action of actions) await run(action);
  logger.info("Staff access removed", {staffId, reason, actions: actions.map((a) => a.type)});
});

module.exports = {revokeStaffAccess};
