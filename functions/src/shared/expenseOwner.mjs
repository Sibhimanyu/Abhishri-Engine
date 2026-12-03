// Who entered an expense: THE one rule, shared by the server trigger that stamps new rows
// (fees/expenseEnteredBy.js), the one-off backfill (scripts/backfill-entered-by.mjs) and the
// web's My Expenses. Pure; the callers read the staff records it asks for.
//
// The person is their staff record (docs/adr/0008-staff-record-is-the-person.md), so an expense
// stores `createdByStaffId`: the staff record of whoever entered it. Older rows have only
// `createdBy`: the email of who entered it, or `teacher_<staffId>` for someone signed in with a
// code. Those resolve as shared/person.mjs resolves an account: the staff record keyed by that
// email (every record made before 2026-12-03) or the one whose `email` field is it. When more
// than one record claims the email, nobody is guessed.
//
// A wallet row's `staffId` is whose wallet it is, which is not always who entered it (finance
// funds someone else's wallet), so it never counts here; the wallet stays shared/wallet.mjs.

const CODE_PREFIX = 'teacher_';
const lower = (s) => String(s ?? '').trim().toLowerCase();

/**
 * What a loader has to read to resolve who entered `expense`: the staff ids to get and the email
 * to query `staff where email == …` with. Nothing when createdByStaffId is already set.
 */
export function entererLookup(expense) {
  if (!expense || expense.createdByStaffId) return { ids: [], email: '' };
  const raw = String(expense.createdBy ?? '').trim();
  if (raw.startsWith(CODE_PREFIX)) return { ids: [raw.slice(CODE_PREFIX.length)], email: '' };
  const email = raw.includes('@') ? lower(raw) : '';
  return { ids: email ? [email] : [], email };
}

/**
 * Who entered `expense`, from the staff records read (staffById: { [id]: data }):
 *   { staffId }                                   createdByStaffId, or the one record it resolves to
 *   { staffId: null, reason, candidates }         reason 'noEnterer' | 'unresolved' | 'ambiguous'
 */
export function resolveEnteredBy(expense, staffById = {}) {
  if (expense?.createdByStaffId) return { staffId: String(expense.createdByStaffId) };
  const raw = String(expense?.createdBy ?? '').trim();
  if (!raw) return { staffId: null, reason: 'noEnterer', candidates: [] };
  let candidates = [];
  if (raw.startsWith(CODE_PREFIX)) {
    const id = raw.slice(CODE_PREFIX.length);
    if (staffById[id]) candidates = [id];
  } else {
    const email = lower(raw);
    const ids = new Set();
    if (staffById[email]) ids.add(email);
    Object.entries(staffById).forEach(([id, s]) => { if (lower(s?.email) === email) ids.add(id); });
    candidates = [...ids].sort();
  }
  if (candidates.length === 1) return { staffId: candidates[0] };
  return { staffId: null, reason: candidates.length ? 'ambiguous' : 'unresolved', candidates };
}

/** The staff id of whoever entered `expense`, or null when that can't be told for sure. */
export function enteredByStaffId(expense, staffById = {}) {
  return expense ? resolveEnteredBy(expense, staffById).staffId : null;
}

/**
 * True when `me` ({ staffId, email }) entered `expense`: its createdByStaffId is my staff id, or
 * (rows from before createdByStaffId) its createdBy is my email. firestore.rules match the same
 * two ways. Someone signed in with a code has no email: staff id only.
 */
export function isEnteredBy(expense, { staffId, email } = {}) {
  if (!expense) return false;
  if (staffId && expense.createdByStaffId === staffId) return true;
  const mine = lower(email);
  return !!mine && lower(expense.createdBy) === mine;
}

/**
 * The backfill: for every expense without createdByStaffId, the staff id to store, when its
 * enterer resolves to exactly one record. `expenses` are { id, ...data }.
 * Returns { writes: [{ id, createdBy, createdByStaffId }], skipped: [{ id, createdBy, reason,
 * candidates }], alreadySet }. Each write sets createdByStaffId and nothing else.
 */
export function backfillPlan(expenses, staffById = {}) {
  const writes = [];
  const skipped = [];
  let alreadySet = 0;
  (expenses || []).forEach((e) => {
    if (!e) return;
    if (e.createdByStaffId) { alreadySet += 1; return; }
    const createdBy = String(e.createdBy ?? '');
    const r = resolveEnteredBy(e, staffById);
    if (r.staffId) writes.push({ id: e.id, createdBy, createdByStaffId: r.staffId });
    else skipped.push({ id: e.id, createdBy, reason: r.reason, candidates: r.candidates });
  });
  return { writes, skipped, alreadySet };
}
