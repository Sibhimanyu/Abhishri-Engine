import { doc, setDoc } from 'firebase/firestore';
import { firestore } from '../firebase';
import { logAudit } from './auditLog';
import { accessDocData, accessAuditEntry } from './userAccess';

/**
 * Writes role / isAdmin on allowed_users/{email} and logs it: exactly what Settings > User
 * Access does on Save. `existing`: the record's data before (null for a new one).
 * Throws if the write fails; the audit entry is best-effort.
 */
export async function saveUserAccess({ email, displayName, role, isAdmin, existing, performedBy }) {
  const emailKey = String(email).toLowerCase().trim();
  await setDoc(doc(firestore, 'allowed_users', emailKey), accessDocData({ email: emailKey, displayName, role, isAdmin }), { merge: true });
  logAudit(accessAuditEntry({ email: emailKey, displayName, role, isAdmin, existing, performedBy }));
}
