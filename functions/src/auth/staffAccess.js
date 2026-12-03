// What the server does to someone's sign-in when their staff record changes. Pure: it gets the
// staff record before and after a write plus the access docs it may touch, and returns the
// actions to run. ./staffAccessTrigger.js reads the docs and runs the actions.
//
// A staff record's `status` is 'left' for someone who has left; a missing status means active.
// Their Arattai sign-in account is uid teacher_<staffId> with allowed_users/teacher_<staffId>
// (see ./teacherSignIn.js). Their email access is allowed_users/{email}.
//
// Actions:
//   { type: 'deleteAccess', id, reason }    delete allowed_users/{id}
//   { type: 'revokeSessions', uid, reason } revoke the auth user's refresh tokens
//   { type: 'disableUser', uid, reason }    disable the auth user (verifyTeacherCode re-enables
//                                           it when an admin later switches sign-in back on)
//   { type: 'skipAdmin', id, reason }       an admin's own access is never removed here; log it
// reason is 'deleted' | 'left' | 'signInOff'.

const LEFT = "left";

// True for someone marked as left. A missing status means active.
const isLeft = (staff) => !!staff && staff.status === LEFT;

// Roles that sign in with email only (the same list as isEmailOnlyAccess in
// shared/signInRules.mjs; shared/person.test.mjs checks they agree).
const EMAIL_ONLY_ROLES = ["admin", "pro"];

// True when this staff record lets its person sign in with an Arattai code: ticked, not left,
// and not holding an email-only role (staff.appRole). Picking Admin or Front office therefore
// counts as switching code sign-in off, and the code account is removed.
const canSignInWithArattai = (staff) => !!staff && staff.arattaiSignIn === true && !isLeft(staff) &&
  !EMAIL_ONLY_ROLES.includes(staff.appRole);

const teacherUid = (staffId) => `teacher_${staffId}`;

const isAdminAccess = (data) => !!data && (data.isAdmin === true || data.role === "admin");

// Why access has to go after this write, or null when nothing changes.
function removalReason(before, after) {
  if (!before) return null;
  if (!after) return "deleted";
  if (!isLeft(before) && isLeft(after)) return "left";
  if (canSignInWithArattai(before) && !canSignInWithArattai(after)) return "signInOff";
  return null;
}

/**
 * @param {object} p
 * @param {string} p.staffId
 * @param {object|null} p.before         staff data before the write (null when created)
 * @param {object|null} p.after          staff data after the write (null when deleted)
 * @param {object|null} p.teacherAccount allowed_users/teacher_<staffId> data, or null if absent
 * @param {{id: string, data: object}|null} p.ownAccess allowed_users/{email} for the staff
 *   member's email, or null if absent (only needed when they are marked as left)
 * @return {object[]} the actions, in order
 */
function planAccessRemoval({staffId, before, after, teacherAccount, ownAccess}) {
  const reason = removalReason(before, after);
  if (!reason) return [];
  const uid = teacherUid(staffId);
  const actions = [];
  if (teacherAccount) actions.push({type: "deleteAccess", id: uid, reason});
  actions.push({type: "revokeSessions", uid, reason});
  actions.push({type: "disableUser", uid, reason});
  if (reason === "left" && ownAccess) {
    actions.push(isAdminAccess(ownAccess.data) ?
      {type: "skipAdmin", id: ownAccess.id, reason} :
      {type: "deleteAccess", id: ownAccess.id, reason});
  }
  return actions;
}

module.exports = {LEFT, isLeft, canSignInWithArattai, teacherUid, removalReason, planAccessRemoval};
