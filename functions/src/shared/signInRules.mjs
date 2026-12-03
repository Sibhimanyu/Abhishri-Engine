// Who may sign in with an Arattai code. Shared by the server (auth/teacherCode.js, which
// enforces it) and the staff profile (which offers the option), so the screen never offers
// what the server refuses. Admins and front office (PRO) sign in with email only: their
// accounts reach fees (decision recorded in docs/roles-and-permissions.md).

/** access: the person's allowed_users/{email} data, or null. */
export function isEmailOnlyAccess(access) {
  return !!access && (access.isAdmin === true || access.role === 'admin' || access.role === 'pro');
}
