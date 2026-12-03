// What onboarding a staff member writes, decided in one place. Staff sign in with email, with an Arattai code, both, or neither
// (docs/roles-and-permissions.md, docs/adr/0008-staff-record-is-the-person.md): with email
// (Google or password: needs an email; the record gets emailSignIn and the server makes their
// allowed_users/{email} account), with a one-time code on Arattai (needs their own mobile; the
// record gets arattaiSignIn, and the server creates their account on first sign-in), or not at
// all. The record always gets a generated id (ids never change; the email is just a field) and
// holds their role as appRole.
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from './phoneFields';
import { ACCESS_ROLES, ARATTAI_ROLES, roleIsEmailOnly } from './userAccess';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * form: { signInEmail, signInArattai (booleans), accessRole (with email sign-in; default teacher), name, email, phone, ...other staff fields }.
 * ctx: { newId: a fresh generated staff id,
 *        signInPhones: { e164: name } of active staff who already sign in with Arattai,
 *        emailTakenBy: { email: name } of staff records that already have that email }.
 * Returns { error } or { error: null, staffId, staff }.
 */
export function planStaffOnboarding(form, { newId, signInPhones = {}, emailTakenBy = {} } = {}) {
  const fail = (error) => ({ error, staffId: null, staff: null });
  const name = String(form.name || '').trim();
  if (!name) return fail('Full name is required.');

  const email = String(form.email || '').trim().toLowerCase();
  const rawPhone = String(form.phone || '').trim();
  if (email && !EMAIL_RE.test(email)) return fail('That email address doesn\'t look right.');
  if (email && emailTakenBy[email]) return fail(`${emailTakenBy[email]} already has this email in the Staff Directory. Open their profile instead.`);
  if (rawPhone) {
    const problem = phoneProblem(rawPhone, { multiple: false });
    if (problem) return fail(`Mobile number: ${problem}`);
  }
  const phone = rawPhone ? normalizePhone(rawPhone) || '' : '';

  const byEmail = form.signInEmail === true;
  const byArattai = form.signInArattai === true;
  const staff = { ...form, name, email, phone, arattaiSignIn: false, emailSignIn: false };
  delete staff.signInEmail;
  delete staff.signInArattai;
  delete staff.accessRole;
  const role = ACCESS_ROLES.some((r) => r.value === form.accessRole) ? form.accessRole : 'teacher';

  if (byEmail && !email) return fail('Enter the email they will sign in with.');
  if (byEmail && byArattai && roleIsEmailOnly(role)) return fail('Admins and front office sign in with email only. Turn off the Arattai code.');
  if (byArattai) {
    if (!phone) return fail('Enter their own mobile number: the sign-in code is sent there on Arattai.');
    const taken = signInPhones[phone];
    if (taken) return fail(`${taken} already signs in with this mobile number. Each person needs their own.`);
    staff.arattaiSignIn = true;
  }
  if (byEmail) staff.emailSignIn = true;
  // Their role. Code sign-in only: Teacher or Staff (admin/front office are email-only).
  if (byEmail) staff.appRole = role;
  else if (byArattai) staff.appRole = ARATTAI_ROLES.includes(role) ? role : 'teacher';
  if (!newId) return fail('Couldn\'t make an id for the new record. Try again.');
  return { error: null, staffId: newId, staff };
}
