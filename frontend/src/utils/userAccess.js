// Someone's app access, as the staff profile shows and edits it. Access lives on the staff
// record (the person: functions/src/shared/person.mjs): `appRole` (their role), `emailSignIn`
// and `arattaiSignIn`. The server copies it onto their sign-in accounts
// (functions/src/auth/staffAccessTrigger.js); nobody writes allowed_users from the web app.
// See docs/roles-and-permissions.md and docs/adr/0008-staff-record-is-the-person.md.
import { isEmailOnlyAccess, arattaiRoleFor } from '../../../functions/src/shared/signInRules.mjs';
import { roleOf } from '../../../functions/src/shared/person.mjs';

/** The roles the staff form offers, with the one-liners from "Roles in plain words". */
export const ACCESS_ROLES = [
  { value: 'teacher', title: 'Teacher', description: 'Student directory and student attendance' },
  { value: 'staff', title: 'Staff', description: 'View directories and attendance; own expenses' },
  { value: 'pro', title: 'Front office', description: 'Students, attendance, logs fee payments; views staff' },
  { value: 'admin', title: 'Admin', description: 'Everything, including fees and settings' },
];

/** The roles an Arattai-code account can have (admins and front office are email-only). */
export const ARATTAI_ROLES = ['teacher', 'staff'];

/** The tiles for an Arattai-only person: Teacher and Staff open, Front office and Admin shut with the email-only reason. */
export function arattaiAccessOptions() {
  return ACCESS_ROLES.map((r) => (ARATTAI_ROLES.includes(r.value) ? r : { ...r, disabled: true, reason: EMAIL_ONLY_REASON }));
}

export const EMAIL_ONLY_REASON = 'Admins and front office sign in with email only, because their accounts reach fees.';

export { arattaiRoleFor, roleOf };

/** Which role an access record shows as: Super Admin (isAdmin) people show as Admin. */
export function accessRoleOf(access) {
  if (!access) return null;
  if (access.isAdmin === true || access.role === 'admin') return 'admin';
  return access.role || 'staff';
}

/** Whether picking `role` rules out an Arattai code (admins and front office: email only). */
export const roleIsEmailOnly = (role) => isEmailOnlyAccess({ role });

/**
 * Whether the person signs in with email: the record's own `emailSignIn` when it has one, else
 * (older records) whether their email account exists.
 */
export function emailSignInOf(staff, emailAccount) {
  if (staff?.emailSignIn === true || staff?.emailSignIn === false) return staff.emailSignIn;
  return !!emailAccount;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * What saving the profile's access choices writes to the staff record, decided in one place.
 * profile: the staff record as read; emailAccount: allowed_users/{email} data or null;
 * form: { email, phone, emailSignIn, arattaiSignIn, accessRole }.
 * Returns { error } or { error: null, fields, audit } where `fields` are the staff fields to
 * merge and `audit` is { from, to } of what changed (null when nothing did).
 */
export function planAccessSave({ profile, emailAccount, form }) {
  const email = String(form.email || '').trim().toLowerCase();
  const hasPhone = !!String(form.phone || '').trim();
  const emailSignIn = form.emailSignIn === true;
  if (emailSignIn && !EMAIL_RE.test(email)) return { error: 'Enter the email they sign in with.' };
  const picked = ACCESS_ROLES.some((r) => r.value === form.accessRole) ? form.accessRole : null;
  // Code sign-in only: Teacher or Staff.
  const role = !emailSignIn && picked && !ARATTAI_ROLES.includes(picked) ? 'teacher' : picked;
  const arattaiSignIn = form.arattaiSignIn === true && hasPhone && !roleIsEmailOnly(role);

  const before = {
    role: roleOf(profile, emailAccount),
    emailSignIn: emailSignInOf(profile, emailAccount),
    arattaiSignIn: profile?.arattaiSignIn === true,
  };
  const anySignIn = emailSignIn || arattaiSignIn;
  const fields = { emailSignIn, arattaiSignIn };
  // A role is kept only for someone who can sign in (or already had one on the record).
  if (role && (anySignIn || profile?.appRole != null)) fields.appRole = role;
  const after = { role: fields.appRole ?? before.role, emailSignIn, arattaiSignIn };
  const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
  const audit = changed.length ? Object.fromEntries(changed.map((k) => [k, { from: before[k] ?? null, to: after[k] ?? null }])) : null;
  return { error: null, fields, audit };
}

/** The audit entry for an access change on the staff record (by staffId, with before/after). */
export function accessAuditEntry({ staffId, name, changes, performedBy }) {
  return {
    action: 'USER_ACCESS_UPDATED',
    module: 'staff_directory',
    targetId: staffId,
    targetName: name || staffId,
    staffId,
    performedBy,
    details: changes,
  };
}
