import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { firestore, auth } from '../firebase';

// The signed-in person's staff id, set by AuthContext; stored on every new entry.
let actorStaffId = null;
export function setAuditActor(staffId) { actorStaffId = staffId || null; }

/**
 * Write an audit_logs entry. Best-effort and non-blocking: a failure here must never
 * break the user's actual action (the write they came here to do), so errors are
 * swallowed after a console warning rather than thrown.
 *
 * `performedBy` must be the caller's own email, or their uid — firestore.rules requires it to
 * match request.auth.token.email or request.auth.uid on create. Pass the current user's
 * email; someone with no email (a teacher who signed in with an Arattai code) passes nothing
 * and is recorded by uid and name instead, never skipped.
 * `staffId`: the staff record the entry is about, when it is about a person. New entries also
 * carry `performedByStaffId` (who did it, as a staff record). Older entries have neither.
 */
export async function logAudit({ action, module, targetId, targetName, performedBy, details, staffId }) {
  const me = auth.currentUser;
  if (!performedBy && me && !me.email) performedBy = me.uid;
  if (!action || !performedBy) {
    console.warn('logAudit called without required action/performedBy — skipping', { action, module, performedBy });
    return;
  }
  try {
    await addDoc(collection(firestore, 'audit_logs'), {
      action,
      module: module || null,
      targetId: targetId || null,
      targetName: targetName || null,
      // An email is stored lowercase; a uid is case-sensitive and kept as is.
      performedBy: performedBy.includes('@') ? performedBy.toLowerCase() : performedBy,
      ...(me && !me.email && performedBy === me.uid ? { performedByName: me.displayName || null } : {}),
      ...(actorStaffId ? { performedByStaffId: actorStaffId } : {}),
      ...(staffId ? { staffId } : {}),
      timestamp: serverTimestamp(),
      details: details || {}
    });
  } catch (err) {
    console.warn('Failed to write audit log entry (action continued regardless):', action, err);
  }
}
