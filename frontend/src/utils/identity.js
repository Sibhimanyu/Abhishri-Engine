// Who "me" is for things a signed-in person does (approvals, audit log, remarks): their email
// when they have one, else their uid. Teachers who sign in with an Arattai code have no email;
// their uid is teacher_<staffId> and their name is on allowed_users/{uid}.

/** { id, name } of the signed-in person; id is '' when nobody is signed in. */
export function identityOf(user, userData) {
  if (!user) return { id: '', name: '' };
  const email = (user.email || '').toLowerCase();
  return {
    id: email || user.uid || '',
    name: userData?.displayName || userData?.name || user.displayName || email || '',
  };
}

/** True for an id that is a uid (no "@"), not an email or the old 'unknown' placeholder. */
export const isUidIdentity = (id) => !!id && id !== 'unknown' && !String(id).includes('@');

/** What to show for a requester/reviewer id; `name` is the looked-up name for a uid. */
export function whoLabel(id, name) {
  if (!id || id === 'unknown') return 'someone';
  if (isUidIdentity(id)) return name || 'someone';
  return id;
}
