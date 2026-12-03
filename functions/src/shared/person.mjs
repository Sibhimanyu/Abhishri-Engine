// The person: who a sign-in account belongs to, what role they have and which phone is theirs.
// Pure, shared by the server (functions) and the web app, so both answer the same way.
//
// The staff record (staff/{staffId}) is the person (docs/adr/0008-staff-record-is-the-person.md).
// Every sign-in account (allowed_users/{email} or allowed_users/teacher_<staffId>) belongs to
// exactly one staff record:
//   - by its `staffId` field when it has one (code accounts always do; the server's staff
//     trigger sets it on email accounts as it syncs them),
//   - else, for older email accounts, by matching the email: the staff record whose id is that
//     email (every live record made before 2026-12-03), or whose `email` field is it.
// That email fallback lives here and nowhere else; it goes once every account carries staffId.
//
// The role lives on the staff record as `appRole` ('teacher' | 'staff' | 'pro' | 'admin').
// A record without one (older records) has the role of its email account. The server copies the
// role onto the person's accounts (planAccountSync), because firestore.rules read the account.
// Code-sign-in accounts only ever get 'teacher' or 'staff' (admins and front office sign in
// with email only: shared/signInRules.mjs).

import { normalizePhone } from './phone.mjs';
import { isEmailOnlyAccess, arattaiRoleFor } from './signInRules.mjs';

export const APP_ROLES = ['teacher', 'staff', 'pro', 'admin'];
const CODE_PREFIX = 'teacher_';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const isAdminAccount = (a) => !!a && (a.isAdmin === true || a.role === 'admin');

/** True for someone marked as left. A missing status means working. */
export const isLeft = (staff) => !!staff && staff.status === 'left';

/** The id of a staff member's code-sign-in account. */
export const codeAccountId = (staffId) => `${CODE_PREFIX}${staffId}`;

/** The role stored on the staff record, or null when it has none (older records). */
export function ownRoleOf(staff) {
  return staff && APP_ROLES.includes(staff.appRole) ? staff.appRole : null;
}

/** The account's email: its `email` field, else its id when that is an email. */
function accountEmail(accountId, account) {
  return lower(account?.email) || (String(accountId ?? '').includes('@') ? lower(accountId) : '');
}

/**
 * What a loader has to read to find an account's staff record: the staff ids to get, and the
 * email to query `staff where email == …` with ('' when none).
 */
export function staffLookup({ accountId, account }) {
  const ids = [];
  if (account?.staffId) ids.push(String(account.staffId));
  if (String(accountId ?? '').startsWith(CODE_PREFIX)) ids.push(String(accountId).slice(CODE_PREFIX.length));
  const email = accountEmail(accountId, account);
  if (email) ids.push(email);
  return { ids: [...new Set(ids)], email };
}

/**
 * The staff id an account belongs to, from the records the loader read
 * (staffById: { [id]: data }), or null.
 */
export function staffIdFor({ accountId, account, staffById = {} }) {
  if (!account) return null;
  // An explicit link is the answer, even when that record is missing (then: nobody).
  if (account.staffId) return staffById[account.staffId] ? String(account.staffId) : null;
  if (String(accountId ?? '').startsWith(CODE_PREFIX)) {
    const id = String(accountId).slice(CODE_PREFIX.length);
    return staffById[id] ? id : null;
  }
  const email = accountEmail(accountId, account);
  if (!email) return null;
  if (staffById[email]) return email;
  const byField = Object.entries(staffById).filter(([, s]) => lower(s?.email) === email).map(([id]) => id).sort();
  return byField[0] ?? null;
}

/**
 * The role someone has, as the staff profile shows it: the staff record's own `appRole`, else
 * their email account's role (Super Admin shows as admin), else 'teacher' for someone who only
 * signs in with a code. null when they have no role at all.
 */
export function roleOf(staff, emailAccount) {
  const own = ownRoleOf(staff);
  if (own) return own;
  if (emailAccount) return isAdminAccount(emailAccount) ? 'admin' : (emailAccount.role || 'staff');
  if (staff?.arattaiSignIn === true) return arattaiRoleFor(staff);
  return null;
}

/** A staff record's one phone, as E.164, or null when it has none that can be used. */
export function phoneOf(staff) {
  return normalizePhone(staff?.phone) || null;
}

/**
 * The person behind a sign-in account:
 *   { staffId, email|null, role, isAdmin, name, phone|null }, or null when the account belongs
 *   to no staff record, or to someone marked as left (admins excepted: their access is never
 *   removed for leaving).
 * `role` and `isAdmin` are what the account holds (what the rules enforce), so they agree with
 * permissions; the staff record's role reaches the account through planAccountSync.
 */
export function personOf({ accountId, account, staffById = {} }) {
  const staffId = staffIdFor({ accountId, account, staffById });
  if (!staffId) return null;
  const staff = staffById[staffId];
  const isAdmin = isAdminAccount(account);
  if (isLeft(staff) && !isAdmin) return null;
  return {
    staffId,
    email: accountEmail(accountId, account) || lower(staff.email) || null,
    role: isAdmin ? 'admin' : (account.role || 'staff'),
    isAdmin,
    name: String(staff.name || account.displayName || account.name || '').trim(),
    phone: phoneOf(staff),
  };
}

/** The account ids a staff record may have: its email account (when it has an email) and its code account. */
export function accountsFor(staffId, staff) {
  const ids = [];
  const email = lower(staff?.email);
  if (email) ids.push(email);
  ids.push(codeAccountId(staffId));
  return ids;
}

/**
 * What the server writes to a person's accounts after their staff record is written, so the
 * accounts carry the record's role and its id. Pure; the trigger reads the accounts and runs it.
 *
 * accounts: { [id]: data | null } for every id in accountsFor(before) and accountsFor(after).
 * Returns actions, in order:
 *   { type: 'setAccess', id, data, create }  create (set) or update allowed_users/{id} with data
 *   { type: 'deleteAccess', id, reason }     reason 'emailOff' | 'emailChanged'
 *   { type: 'skipAdmin', id, reason }        an admin's account is never removed here; log it
 *   { type: 'conflict', id, staffId }        the email account belongs to another staff record
 *
 * The record's `emailSignIn`: true = an email account should exist (made here when missing),
 * false = it should not (removed), missing (older records) = leave what exists. Only accounts
 * that are this person's are touched. Someone marked as left is handled by planAccessRemoval
 * (auth/staffAccess.js), so nothing is synced for them.
 */
export function planAccountSync({ staffId, before, after, accounts = {} }) {
  if (!after || isLeft(after)) return [];
  const actions = [];
  const role = ownRoleOf(after);
  const name = String(after.name || '').trim();
  const mine = (acct) => !!acct && (!acct.staffId || acct.staffId === staffId);
  // Admin after this write: the record's role when it has one, else what the account says.
  const staysAdmin = (acct) => (role ? role === 'admin' : isAdminAccount(acct));
  const remove = (id, reason) => actions.push(staysAdmin(accounts[id]) ? { type: 'skipAdmin', id, reason } : { type: 'deleteAccess', id, reason });

  // The email account.
  const email = lower(after.email);
  const oldEmail = lower(before?.email);
  const want = after.emailSignIn;
  let carried = null; // the account being moved to a changed email
  if (oldEmail && oldEmail !== email && mine(accounts[oldEmail]) && want !== false) {
    carried = accounts[oldEmail];
    remove(oldEmail, 'emailChanged');
  }
  const current = email ? accounts[email] : null;
  if (email && current && !mine(current)) {
    actions.push({ type: 'conflict', id: email, staffId: String(current.staffId) });
  } else if (email && want === false) {
    if (current) remove(email, 'emailOff');
  } else if (email && (current || carried || want === true)) {
    const base = current || carried;
    const data = { staffId };
    if (role) {
      data.role = role;
      data.isAdmin = role === 'admin' ? base?.isAdmin === true : false;
    }
    if (current) {
      const changed = Object.fromEntries(Object.entries(data).filter(([k, v]) => current[k] !== v));
      if (Object.keys(changed).length) actions.push({ type: 'setAccess', id: email, data: changed, create: false });
    } else {
      const fresh = { email, displayName: name || base?.displayName || '', ...data };
      if (!role) {
        if (base?.role) fresh.role = base.role;
        else if (!base) fresh.role = 'teacher';
        fresh.isAdmin = base?.isAdmin === true;
      }
      actions.push({ type: 'setAccess', id: email, data: fresh, create: true });
    }
  }

  // The code account: only teacher or staff, and only while code sign-in is allowed (turning
  // it off, or picking an email-only role, removes it: planAccessRemoval).
  const codeId = codeAccountId(staffId);
  const code = accounts[codeId];
  if (code && after.arattaiSignIn === true && !isEmailOnlyAccess({ role: role || '' }) && (code.role === 'teacher' || code.role === 'staff')) {
    const data = { role: arattaiRoleFor(after), staffId };
    const changed = Object.fromEntries(Object.entries(data).filter(([k, v]) => code[k] !== v));
    if (Object.keys(changed).length) actions.push({ type: 'setAccess', id: codeId, data: changed, create: false });
  }
  return actions;
}
