// The Staff Directory list: one row per person.
//
// A person is their staff record (`staff/{id}`). App accounts (`allowed_users/{id}`) attach
// to it: an email account by matching email, an Arattai sign-in account (`teacher_<staffId>`,
// no email) by its `staffId`. An account with no staff record still gets a row of its own.
// The row's `id` is the staff record's id when there is one (that is what the profile opens).

const isPersonAccount = (u) => !(u?.role === 'student' || u?.permissionGroup === 'student' || u?.permissionGroup === 'parent');
const lower = (s) => String(s || '').trim().toLowerCase();
const emailOf = (account, accountId) => lower(account.email) || (String(accountId).includes('@') ? lower(accountId) : '');

/** staffById, usersById: { [docId]: data } → [{ id, name, email, designation, phone, wing, hasProfile, hasLeft }]. */
export function directoryRows(staffById, usersById) {
  const records = Object.entries(staffById || {});
  const byEmail = new Map(records.filter(([, s]) => lower(s.email)).map(([id, s]) => [lower(s.email), id]));
  const accountFor = {};
  const loose = [];
  Object.entries(usersById || {}).forEach(([uid, u]) => {
    if (!isPersonAccount(u)) return;
    const email = emailOf(u, uid);
    const staffId = (u.staffId && staffById[u.staffId] ? String(u.staffId) : null)
      || (email && byEmail.get(email))
      || (staffById[uid] ? uid : null);
    if (staffId) accountFor[staffId] = accountFor[staffId] || { uid, u };
    else loose.push({ uid, u, email });
  });

  const fromStaff = records.map(([id, s]) => {
    const u = accountFor[id]?.u || {};
    const email = lower(s.email) || emailOf(u, accountFor[id]?.uid || '');
    return row(id, s, u, email);
  });
  const fromAccounts = loose.map(({ uid, u, email }) => row(uid, {}, u, email));
  return [...fromStaff, ...fromAccounts];
}

function row(id, profile, account, email) {
  return {
    id,
    email,
    name: profile.name || account.displayName || account.name || (email ? email.split('@')[0] : ''),
    designation: profile.designation || (account.isAdmin ? 'Administrator' : 'Staff Member'),
    phone: profile.phone || '',
    wing: profile.wing || '',
    hasProfile: !!profile.name,
    hasLeft: profile.status === 'left',
  };
}
