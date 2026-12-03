// Settings > Users: one row per sign-in account, with the staff record it belongs to
// (functions/src/shared/person.mjs decides which). Read-only: each row opens the staff profile,
// where access is changed.
import { staffIdFor, isLeft } from '../../../functions/src/shared/person.mjs';

const isPersonAccount = (u) => !(u?.role === 'student' || u?.permissionGroup === 'student' || u?.permissionGroup === 'parent');
const lower = (s) => String(s || '').trim().toLowerCase();

/**
 * usersById, staffById: { [docId]: data } →
 * [{ id, staffId|null, name, email, role, superAdmin, hasLeft }], sorted by name.
 * `role` is what the account holds (what the rules enforce); `superAdmin` is its isAdmin flag.
 */
export function userRows(usersById, staffById) {
  return Object.entries(usersById || {})
    .filter(([, u]) => isPersonAccount(u))
    .map(([id, u]) => {
      const staffId = staffIdFor({ accountId: id, account: u, staffById });
      const s = staffId ? staffById[staffId] : null;
      const email = lower(u.email) || (id.includes('@') ? lower(id) : '');
      return {
        id,
        staffId,
        name: String(s?.name || u.displayName || u.name || '').trim(),
        email,
        role: u.role === 'admin' || u.isAdmin === true ? 'admin' : (u.role || 'staff'),
        superAdmin: u.isAdmin === true,
        hasLeft: isLeft(s),
      };
    })
    .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, undefined, { sensitivity: 'base' }));
}

/** Where a row's staff profile opens (Staff Directory), or null without a staff record. */
export const staffLinkFor = (row) => (row.staffId ? `/staff?open=${encodeURIComponent(row.staffId)}` : null);

/** The Staff Directory's "add staff" form, started with this email and name. */
export function addStaffLinkFor({ email, name }) {
  const q = new URLSearchParams({ add: '1' });
  if (email) q.set('email', lower(email));
  if (name) q.set('name', String(name));
  return `/staff?${q}`;
}
