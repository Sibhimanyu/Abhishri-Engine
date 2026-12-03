// What onboarding a staff member writes, decided in one place. Staff sign in one of three ways
// (docs/roles-and-permissions.md, docs/adr): with email (Google or password: needs an email,
// which is also the staff record's id, plus an allowed_users/{email} access record), with a
// one-time code on Arattai (teachers: needs their own mobile; the record gets a generated id and
// arattaiSignIn, and the server creates their account on first sign-in), or not at all.
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';
import { phoneProblem } from './phoneFields';

export const SIGN_IN = { ARATTAI: 'arattai', EMAIL: 'email', NONE: 'none' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * form: { signIn, name, email, phone, ...other staff fields }.
 * ctx: { newId: a fresh staff id for records not keyed by email,
 *        signInPhones: { e164: name } of active staff who already sign in with Arattai }.
 * Returns { error } or { error: null, staffId, staff, access: { id, data } | null }.
 */
export function planStaffOnboarding(form, { newId, signInPhones = {} } = {}) {
  const fail = (error) => ({ error, staffId: null, staff: null, access: null });
  const name = String(form.name || '').trim();
  if (!name) return fail('Full name is required.');

  const email = String(form.email || '').trim().toLowerCase();
  const rawPhone = String(form.phone || '').trim();
  if (email && !EMAIL_RE.test(email)) return fail('That email address doesn\'t look right.');
  if (rawPhone) {
    const problem = phoneProblem(rawPhone, { multiple: false });
    if (problem) return fail(`Mobile number: ${problem}`);
  }
  const phone = rawPhone ? normalizePhone(rawPhone) || '' : '';

  const { signIn } = form;
  const staff = { ...form, name, email, phone, arattaiSignIn: false };
  delete staff.signIn;

  if (signIn === SIGN_IN.EMAIL) {
    if (!email) return fail('Enter the email they will sign in with.');
    return { error: null, staffId: email, staff, access: { id: email, data: { email, displayName: name, role: 'teacher' } } };
  }
  if (signIn === SIGN_IN.ARATTAI) {
    if (!phone) return fail('Enter their own mobile number: the sign-in code is sent there on Arattai.');
    const taken = signInPhones[phone];
    if (taken) return fail(`${taken} already signs in with this mobile number. Each person needs their own.`);
    return { error: null, staffId: newId, staff: { ...staff, arattaiSignIn: true }, access: null };
  }
  return { error: null, staffId: newId, staff, access: null };
}
