// Stamps who entered an expense: the one writer of `createdByStaffId` for rows that arrive
// without it (older web builds, the iOS app, any client). The web sets it itself when it knows
// the signed-in person's staff id; this fills the rest. Who it is comes from
// shared/expenseOwner.mjs, the same rule the backfill uses.
//
// Only createdByStaffId is ever written, and only while it is still missing (checked inside a
// transaction), so nothing else on the row changes. It runs on create only: its own update is
// not a create, so it can't trigger itself. syncStaffWalletBalance sees the update and
// recomputes the same balance (amount and staffId are untouched).
const admin = require("firebase-admin");
const logger = require("firebase-functions/logger");
const {onDocumentCreated} = require("firebase-functions/v2/firestore");

/**
 * Sets expenses/{expenseId}.createdByStaffId when it is missing and the enterer resolves to
 * exactly one staff record. Returns what it did: 'set' | 'alreadySet' | 'gone' | a skip reason.
 * @param {object} db Firestore (admin.firestore()).
 * @param {string} expenseId The expense document id.
 * @return {Promise<string>} What it did.
 */
async function stampEnteredBy(db, expenseId) {
  const {entererLookup, resolveEnteredBy} = await import("../shared/expenseOwner.mjs");
  const ref = db.collection("expenses").doc(expenseId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "gone";
    const expense = snap.data();
    if (expense.createdByStaffId) return "alreadySet";
    const {ids, email} = entererLookup(expense);
    const [byId, byEmail] = await Promise.all([
      Promise.all(ids.map((id) => tx.get(db.collection("staff").doc(id)))),
      email ? tx.get(db.collection("staff").where("email", "==", email).limit(3)) : null,
    ]);
    const staffById = {};
    byId.forEach((s, i) => {
      if (s.exists) staffById[ids[i]] = s.data();
    });
    (byEmail?.docs || []).forEach((d) => {
      staffById[d.id] = d.data();
    });
    const r = resolveEnteredBy(expense, staffById);
    if (!r.staffId) {
      logger.warn("Expense entered by: can't tell whose staff record entered it; left unset", {expenseId, reason: r.reason, candidates: r.candidates});
      return r.reason;
    }
    tx.update(ref, {createdByStaffId: r.staffId});
    return "set";
  });
}

const stampExpenseEnteredBy = onDocumentCreated("expenses/{expenseId}", async (event) => {
  if (event.data?.data()?.createdByStaffId) return;
  await stampEnteredBy(admin.firestore(), event.params.expenseId);
});

module.exports = {stampExpenseEnteredBy, stampEnteredBy};
