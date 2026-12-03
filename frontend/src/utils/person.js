// The signed-in person on the web: reads the staff records their account may belong to and lets
// the shared module decide (functions/src/shared/person.mjs; the server's twin is
// functions/src/shared/access.js loadPersonFor).
import { collection, doc, query, where, limit } from 'firebase/firestore';
import { firestore } from '../firebase';
import { getDoc, getDocs } from './firestoreRead';
import { staffLookup, personOf } from '../../../functions/src/shared/person.mjs';

// A candidate record the rules don't let this person read isn't theirs (staff records are
// readable by their owner), so a denied read counts as "not this one".
const unlessDenied = (promise) => promise.catch((err) => {
  if (err?.code === 'permission-denied') return null;
  throw err;
});

/** { staffId, email, role, isAdmin, name, phone } for allowed_users/{accountId}, or null. */
export async function loadPerson(accountId, account) {
  const { ids, email } = staffLookup({ accountId, account });
  const [byId, byEmail] = await Promise.all([
    Promise.all(ids.map((id) => unlessDenied(getDoc(doc(firestore, 'staff', id))))),
    email ? unlessDenied(getDocs(query(collection(firestore, 'staff'), where('email', '==', email), limit(2)))) : null,
  ]);
  const staffById = {};
  byId.forEach((snap, i) => { if (snap?.exists()) staffById[ids[i]] = snap.data(); });
  byEmail?.docs.forEach((d) => { staffById[d.id] = d.data(); });
  return personOf({ accountId, account, staffById });
}
