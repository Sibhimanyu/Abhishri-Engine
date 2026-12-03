// node --test src/shared/person.test.mjs
// The person table (who an account belongs to) and the role-sync plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { personOf, staffLookup, staffIdFor, roleOf, phoneOf, accountsFor, planAccountSync, ownRoleOf, APP_ROLES } from './person.mjs';
import { isEmailOnlyAccess } from './signInRules.mjs';

// Live today: email staff whose record id is their email; new staff have generated ids.
const staffById = {
  'owner@x.in': { name: 'Owner', email: 'owner@x.in', phone: '98765 43210' },
  'office@x.in': { name: 'Sathya', email: 'office@x.in', phone: '' },
  Ab12: { name: 'Lakshmi', phone: '+91 98000 00001', arattaiSignIn: true, appRole: 'teacher' },
  Gen9: { name: 'Kala', email: 'kala@x.in', phone: '9800000002', appRole: 'staff', emailSignIn: true },
  Gone: { name: 'Ravi', email: 'ravi@x.in', status: 'left' },
  GoneAdmin: { name: 'Old admin', email: 'oldadmin@x.in', status: 'left' },
};

test('person table: email admin (Super Admin flag, record keyed by email)', () => {
  const p = personOf({ accountId: 'owner@x.in', account: { isAdmin: true }, staffById });
  assert.deepEqual(p, { staffId: 'owner@x.in', email: 'owner@x.in', role: 'admin', isAdmin: true, name: 'Owner', phone: '+919876543210' });
});

test('person table: front office (PRO) by email', () => {
  const p = personOf({ accountId: 'office@x.in', account: { email: 'office@x.in', role: 'pro' }, staffById });
  assert.equal(p.staffId, 'office@x.in');
  assert.equal(p.role, 'pro');
  assert.equal(p.isAdmin, false);
  assert.equal(p.phone, null);
});

test('person table: code-sign-in teacher, by the account id and by its staffId', () => {
  assert.equal(personOf({ accountId: 'teacher_Ab12', account: { role: 'teacher' }, staffById }).staffId, 'Ab12');
  const p = personOf({ accountId: 'teacher_Ab12', account: { role: 'teacher', staffId: 'Ab12' }, staffById });
  assert.deepEqual(p, { staffId: 'Ab12', email: null, role: 'teacher', isAdmin: false, name: 'Lakshmi', phone: '+919800000001' });
});

test('person table: an email account on a record with a generated id, by staffId or by the email field', () => {
  assert.equal(personOf({ accountId: 'kala@x.in', account: { role: 'staff', staffId: 'Gen9' }, staffById }).staffId, 'Gen9');
  assert.equal(personOf({ accountId: 'kala@x.in', account: { role: 'staff' }, staffById }).staffId, 'Gen9');
  assert.equal(personOf({ accountId: 'uid-1', account: { email: 'Kala@X.in', role: 'staff' }, staffById }).staffId, 'Gen9');
});

test('person table: an account with no staff record is nobody', () => {
  assert.equal(personOf({ accountId: 'stranger@x.in', account: { role: 'teacher' }, staffById }), null);
  assert.equal(personOf({ accountId: 'teacher_Nope', account: { role: 'teacher' }, staffById }), null);
  // An explicit link to a missing record does not fall back to the email.
  assert.equal(personOf({ accountId: 'owner@x.in', account: { staffId: 'Deleted', isAdmin: true }, staffById }), null);
  assert.equal(personOf({ accountId: 'x', account: null, staffById }), null);
});

test('person table: someone marked as left is nobody, unless they are an admin', () => {
  assert.equal(personOf({ accountId: 'ravi@x.in', account: { role: 'teacher' }, staffById: { 'ravi@x.in': staffById.Gone } }), null);
  assert.equal(personOf({ accountId: 'ravi@x.in', account: { role: 'teacher' }, staffById }), null);
  assert.equal(personOf({ accountId: 'oldadmin@x.in', account: { role: 'admin' }, staffById }).staffId, 'GoneAdmin');
});

test('staffLookup says what to read: the linked id, the code id, the email (as id and field)', () => {
  assert.deepEqual(staffLookup({ accountId: 'teacher_Ab12', account: { staffId: 'Ab12' } }), { ids: ['Ab12'], email: '' });
  assert.deepEqual(staffLookup({ accountId: 'Owner@x.in', account: {} }), { ids: ['owner@x.in'], email: 'owner@x.in' });
  assert.deepEqual(staffLookup({ accountId: 'kala@x.in', account: { staffId: 'Gen9' } }), { ids: ['Gen9', 'kala@x.in'], email: 'kala@x.in' });
});

test('staffIdFor: two records with the same email field pick one, steadily', () => {
  const twins = { B: { email: 'a@x.in' }, A: { email: 'a@x.in' } };
  assert.equal(staffIdFor({ accountId: 'a@x.in', account: {}, staffById: twins }), 'A');
});

test('roleOf: the record\'s own role wins; else the email account; else teacher for code-only; else none', () => {
  assert.equal(roleOf({ appRole: 'pro' }, { role: 'teacher' }), 'pro');
  assert.equal(roleOf({}, { role: 'pro' }), 'pro');
  assert.equal(roleOf({}, { isAdmin: true }), 'admin');
  assert.equal(roleOf({}, {}), 'staff');
  assert.equal(roleOf({ arattaiSignIn: true }, null), 'teacher');
  assert.equal(roleOf({ arattaiSignIn: true, appRole: 'staff' }, null), 'staff');
  assert.equal(roleOf({}, null), null);
  assert.equal(ownRoleOf({ appRole: 'Super' }), null);
});

test('phoneOf: the staff record\'s one phone, E.164, or null', () => {
  assert.equal(phoneOf({ phone: '098765 43210' }), '+919876543210');
  assert.equal(phoneOf({ phone: '12345' }), null);
  assert.equal(phoneOf({}), null);
  assert.equal(phoneOf(null), null);
});

test('email-only roles agree with signInRules', () => {
  assert.deepEqual(APP_ROLES.filter((role) => isEmailOnlyAccess({ role })), ['pro', 'admin']);
});

test('accountsFor: the email account (when there is an email) and the code account', () => {
  assert.deepEqual(accountsFor('Gen9', { email: ' Kala@x.in ' }), ['kala@x.in', 'teacher_Gen9']);
  assert.deepEqual(accountsFor('Ab12', {}), ['teacher_Ab12']);
});

// --- The role-sync plan ---
const sync = (before, after, accounts = {}, staffId = 'S1') => planAccountSync({ staffId, before, after, accounts });
const T = { name: 'Lakshmi', email: 'l@x.in' };

test('older record (no appRole, no emailSignIn): only links the existing email account', () => {
  assert.deepEqual(sync(T, T, { 'l@x.in': { role: 'teacher' } }), [{ type: 'setAccess', id: 'l@x.in', data: { staffId: 'S1' }, create: false }]);
  assert.deepEqual(sync(T, T, { 'l@x.in': { role: 'teacher', staffId: 'S1' } }), []);
  assert.deepEqual(sync(T, T, {}), []); // never creates without emailSignIn
});

test('the record\'s role is copied to the email account; picking a lower role clears isAdmin', () => {
  assert.deepEqual(sync(T, { ...T, appRole: 'pro' }, { 'l@x.in': { role: 'teacher', staffId: 'S1' } }),
    [{ type: 'setAccess', id: 'l@x.in', data: { role: 'pro', isAdmin: false }, create: false }]);
  assert.deepEqual(sync(T, { ...T, appRole: 'teacher' }, { 'l@x.in': { role: 'admin', isAdmin: true, staffId: 'S1' } }),
    [{ type: 'setAccess', id: 'l@x.in', data: { role: 'teacher', isAdmin: false }, create: false }]);
});

test('picking Admin keeps the account\'s own Super Admin flag', () => {
  assert.deepEqual(sync(T, { ...T, appRole: 'admin' }, { 'l@x.in': { isAdmin: true, staffId: 'S1' } }),
    [{ type: 'setAccess', id: 'l@x.in', data: { role: 'admin' }, create: false }]);
  assert.deepEqual(sync(T, { ...T, appRole: 'admin' }, { 'l@x.in': { role: 'pro', staffId: 'S1' } }),
    [{ type: 'setAccess', id: 'l@x.in', data: { role: 'admin', isAdmin: false }, create: false }]);
});

test('emailSignIn true makes the email account with the record\'s role', () => {
  assert.deepEqual(sync(null, { ...T, appRole: 'staff', emailSignIn: true }), [
    { type: 'setAccess', id: 'l@x.in', data: { email: 'l@x.in', displayName: 'Lakshmi', staffId: 'S1', role: 'staff', isAdmin: false }, create: true },
  ]);
  assert.equal(sync(null, { ...T, emailSignIn: true })[0].data.role, 'teacher');
});

test('emailSignIn false removes their email account; an admin\'s is kept and logged', () => {
  assert.deepEqual(sync(T, { ...T, emailSignIn: false }, { 'l@x.in': { role: 'teacher' } }), [{ type: 'deleteAccess', id: 'l@x.in', reason: 'emailOff' }]);
  assert.deepEqual(sync(T, { ...T, emailSignIn: false }, { 'l@x.in': { isAdmin: true } }), [{ type: 'skipAdmin', id: 'l@x.in', reason: 'emailOff' }]);
  assert.deepEqual(sync(T, { ...T, emailSignIn: false }, {}), []);
  // Demoted in the same save: no longer an admin, so the account goes.
  assert.deepEqual(sync(T, { ...T, appRole: 'teacher', emailSignIn: false }, { 'l@x.in': { isAdmin: true } }), [{ type: 'deleteAccess', id: 'l@x.in', reason: 'emailOff' }]);
  assert.deepEqual(sync(T, { ...T, appRole: 'admin', emailSignIn: false }, { 'l@x.in': { role: 'teacher' } }), [{ type: 'skipAdmin', id: 'l@x.in', reason: 'emailOff' }]);
});

test('an email account that belongs to another staff record is never touched', () => {
  const other = { 'l@x.in': { role: 'pro', staffId: 'S2' } };
  assert.deepEqual(sync(T, { ...T, appRole: 'teacher', emailSignIn: false }, other), [{ type: 'conflict', id: 'l@x.in', staffId: 'S2' }]);
});

test('a changed email moves the account: the new one gets its role, the old one goes', () => {
  const after = { ...T, email: 'new@x.in' };
  assert.deepEqual(sync(T, after, { 'l@x.in': { role: 'pro', isAdmin: false, displayName: 'L', staffId: 'S1' } }), [
    { type: 'deleteAccess', id: 'l@x.in', reason: 'emailChanged' },
    { type: 'setAccess', id: 'new@x.in', data: { email: 'new@x.in', displayName: 'Lakshmi', staffId: 'S1', role: 'pro', isAdmin: false }, create: true },
  ]);
  // An admin's old account is kept (logged); the new one is still made, as admin.
  const moved = sync(T, after, { 'l@x.in': { isAdmin: true } });
  assert.deepEqual(moved[0], { type: 'skipAdmin', id: 'l@x.in', reason: 'emailChanged' });
  assert.deepEqual(moved[1].data, { email: 'new@x.in', displayName: 'Lakshmi', staffId: 'S1', isAdmin: true });
});

test('the code account follows the role (teacher/staff only) and gets the staffId', () => {
  const C = { name: 'Kala', arattaiSignIn: true };
  assert.deepEqual(sync(C, { ...C, appRole: 'staff' }, { teacher_S1: { role: 'teacher', staffId: 'S1' } }),
    [{ type: 'setAccess', id: 'teacher_S1', data: { role: 'staff' }, create: false }]);
  assert.deepEqual(sync(C, C, { teacher_S1: { role: 'teacher', staffId: 'S1' } }), []);
  // Email-only role or sign-in off: removal is planAccessRemoval's job, nothing synced here.
  assert.deepEqual(sync(C, { ...C, appRole: 'pro' }, { teacher_S1: { role: 'teacher', staffId: 'S1' } }), []);
  assert.deepEqual(sync(C, { ...C, arattaiSignIn: false }, { teacher_S1: { role: 'teacher' } }), []);
  // An account an admin turned into anything else is left alone.
  assert.deepEqual(sync(C, { ...C, appRole: 'staff' }, { teacher_S1: { role: 'admin' } }), []);
});

test('nothing is synced for someone deleted or marked as left', () => {
  assert.deepEqual(sync(T, null, { 'l@x.in': { role: 'teacher' } }), []);
  assert.deepEqual(sync(T, { ...T, status: 'left', appRole: 'pro' }, { 'l@x.in': { role: 'teacher' } }), []);
});
