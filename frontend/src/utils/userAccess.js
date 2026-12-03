// How someone's app access (allowed_users/{email}: role, isAdmin) is read, decided and recorded,
// in one place. Used by User Access (Settings) and by the staff form's "App access" choice, so
// both write the same fields and log the same way (docs/roles-and-permissions.md).
import { isEmailOnlyAccess, arattaiRoleFor } from '../../../functions/src/shared/signInRules.mjs';

/** The roles the staff form offers, with the one-liners from "Roles in plain words". */
export const ACCESS_ROLES = [
  { value: 'teacher', title: 'Teacher', description: 'Student directory and student attendance' },
  { value: 'staff', title: 'Staff', description: 'View directories and attendance; own expenses' },
  { value: 'pro', title: 'Front office', description: 'Students, attendance, logs fee payments; views staff' },
  { value: 'admin', title: 'Admin', description: 'Everything, including fees and settings' },
];

/** The roles an Arattai-code account can have (admins and front office are email-only). */
export const ARATTAI_ROLES = ['teacher', 'staff'];

/** The staff record's appRole for a picked role: teacher/staff as picked, otherwise undefined (not an Arattai role). */
export const appRoleFor = (role) => (ARATTAI_ROLES.includes(role) ? role : undefined);

/** The tiles for an Arattai-only person: Teacher and Staff open, Front office and Admin shut with the email-only reason. */
export function arattaiAccessOptions() {
  return ACCESS_ROLES.map((r) => (ARATTAI_ROLES.includes(r.value) ? r : { ...r, disabled: true, reason: EMAIL_ONLY_REASON }));
}

export const EMAIL_ONLY_REASON = 'Admins and front office sign in with email only, because their accounts reach fees.';

export { arattaiRoleFor };

/** Which role an access record shows as: Super Admin (isAdmin) people show as Admin. */
export function accessRoleOf(access) {
  if (!access) return null;
  if (access.isAdmin === true || access.role === 'admin') return 'admin';
  return access.role || 'staff';
}

/**
 * The role and isAdmin the record would hold after picking `role` on the tiles, or null when
 * that changes nothing. Picking Admin keeps the record's own isAdmin flag (as the User Access
 * screen's role list does); picking anything else must clear it, or they would stay Admin.
 */
export function planRoleChange(existing, role) {
  if (!role || accessRoleOf(existing) === role) return null;
  return { role, isAdmin: role === 'admin' ? existing?.isAdmin === true : false };
}

/** The access the record has once `role` is picked (for rules such as email-only). */
export function effectiveAccess(existing, role) {
  const change = planRoleChange(existing, role);
  return change ? { ...(existing || {}), ...change } : existing || null;
}

/** Whether picking `role` rules out an Arattai code (admins and front office: email only). */
export const roleIsEmailOnly = (role) => isEmailOnlyAccess({ role });

/** The allowed_users document the User Access screen writes (merge). */
export function accessDocData({ email, displayName, role, isAdmin, now = new Date().toISOString() }) {
  return { email, displayName: displayName || '', role, isAdmin: !!isAdmin, updatedAt: now };
}

/** The audit entry for every access-level change: explicit before/after on role and isAdmin. */
export function accessAuditEntry({ email, displayName, role, isAdmin, existing, performedBy }) {
  return {
    action: existing ? 'USER_ACCESS_UPDATED' : 'USER_ACCESS_CREATED',
    module: 'staff_directory',
    targetId: email,
    targetName: displayName || email,
    performedBy,
    details: {
      role: { from: existing?.role ?? null, to: role },
      isAdmin: { from: existing?.isAdmin ?? false, to: !!isAdmin },
    },
  };
}
