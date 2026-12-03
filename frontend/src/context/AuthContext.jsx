import React, { createContext, useContext, useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, firestore } from '../firebase';
import { writeSessionHint } from '../utils/sessionHint';
import { identifyForHeresay } from '../utils/heresay';
import { getDoc as readDoc } from '../utils/firestoreRead';
import { resolvePermissions } from '../utils/access';
import { loadPerson } from '../utils/person';
import { setAuditActor } from '../utils/auditLog';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

const LOOKUP_GIVE_UP_MS = 15000;

// The role's permission_groups document plus the record's own grants (utils/access.js).
// A role with no group document gets nothing beyond its grants: no built-in defaults.
async function loadPermissions(data) {
  if (data.isAdmin || data.role === 'admin') return resolvePermissions(data, null);
  const roleDoc = await readDoc(doc(firestore, 'permission_groups', data.role || 'staff'));
  return resolvePermissions(data, roleDoc.exists() ? (roleDoc.data().permissions || {}) : null);
}

// Finds the user's access record — allowed_users/{uid}, else allowed_users/{email} — and
// reports it through onResult, again whenever it changes. Returns a cleanup function.
//
// Both documents are *listened to*, not read once. Records are keyed by email (a few older
// ones by UID), and the UID listener never fires again for those, so a one-time email
// read that failed — a slow first connection right after sign-in — used to leave
// staff who do have access stuck on "Access Unauthorized" until they reloaded. Listeners
// retry on their own and pick up the record as soon as the server answers.
//
// "Unauthorized" is only reported once the server itself (not the local cache) has said
// neither document exists. If nothing has been heard after LOOKUP_GIVE_UP_MS the lookup
// reports 'error' (a "couldn't load" screen, not "no access"), and still keeps listening:
// a late answer replaces it.
//
// Two sign-ins never get as far as the record, matching what the security rules allow:
// anyone who signed in by phone (parents use the Arattai mini app; staff must use email) get 'staff-phone', and email/password accounts that haven't proven
// they own the inbox get 'unverified' (anyone can create one for any address).
function watchAccessRecord(user, onResult) {
  const snaps = { uid: null, email: null };
  let seq = 0;
  let settled = false;
  let stopped = false;
  const unsubs = [];

  const report = (next) => {
    settled = true;
    clearTimeout(giveUp);
    onResult(next);
  };

  const evaluate = async () => {
    const mine = ++seq;
    const found = [snaps.uid, snaps.email].find(snap => snap?.exists());
    if (!found) {
      const serverSaysMissing = (snap) => snap && !snap.metadata.fromCache;
      if (serverSaysMissing(snaps.uid) && (!user.email || serverSaysMissing(snaps.email))) {
        report({ role: 'unauthorized', permissions: {} });
      }
      return;
    }

    const data = found.data();
    const accountId = found === snaps.uid ? user.uid : user.email.toLowerCase();
    try {
      // The person (their staff record) only adds staffId: access never waits on it failing.
      const [permissions, person] = await Promise.all([
        loadPermissions(data),
        loadPerson(accountId, data).catch((err) => {
          console.error('Failed to look up the staff record for this account:', err);
          return null;
        }),
      ]);
      if (mine === seq) report({ ...data, permissions, person, staffId: person?.staffId || null });
    } catch (err) {
      console.error('Failed to load permissions:', err);
      if (mine === seq && !settled) report({ role: 'error', permissions: {} });
    }
  };

  const listen = (key, id) => onSnapshot(
    doc(firestore, 'allowed_users', id),
    { includeMetadataChanges: true }, // so the cache -> server confirmation re-evaluates
    (snap) => { snaps[key] = snap; evaluate(); },
    (err) => {
      console.error(`allowed_users/${id} listener failed:`, err);
      if (!settled) report({ role: 'error', permissions: {} });
    },
  );

  const giveUp = setTimeout(() => {
    if (!settled) report({ role: 'error', permissions: {} });
  }, LOOKUP_GIVE_UP_MS);

  user.getIdTokenResult().then(t => t.signInProvider).catch(() => null).then((provider) => {
    if (stopped) return;
    if (provider === 'phone') return report({ role: 'staff-phone', permissions: {} });
    if (user.email && !user.emailVerified) return report({ role: 'unverified', permissions: {} });
    unsubs.push(listen('uid', user.uid));
    if (user.email) unsubs.push(listen('email', user.email.toLowerCase()));
  });

  return () => {
    stopped = true;
    seq++;
    clearTimeout(giveUp);
    unsubs.forEach(unsub => unsub());
  };
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Cleanup for the signed-in user's listeners and timer; replaced on every auth change.
    let stopLookup = () => {};

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      stopLookup();
      stopLookup = () => {};

      if (!user) {
        writeSessionHint('');
        setCurrentUser(null);
        setUserData(null);
        setLoading(false);
        return;
      }

      // Back to loading until this user's access record is read. After a sign-out
      // `loading` is already false and `userData` null, so without this the app
      // flashed "Access Unauthorized" at staff who do have access while it looked
      // them up (and queued a bogus access request if the lookup took over 5s).
      setLoading(true);
      setUserData(null);
      setCurrentUser(user);

      const startLookup = () => watchAccessRecord(user, (next) => {
        setUserData(next);
        setLoading(false);
      });

      // Parents who opened the Arattai mini app signed in with a custom token minted by
      // the server (startArattaiMiniApp): no email, no phone number, claim via=arattai.
      // They are parents, and never staff. Phone-code sessions are not parents any more.
      if (!user.email && user.uid.startsWith('arattai_')) {
        let cancelled = false;
        stopLookup = () => { cancelled = true; };
        user.getIdTokenResult().then((t) => {
          if (cancelled) return;
          if (t.claims.via === 'arattai' && t.claims.portalPhone) {
            setUserData({ role: 'parent', dashboardType: 'parent', phoneNumber: t.claims.portalPhone, permissions: {} });
            setLoading(false);
          } else {
            stopLookup = startLookup();
          }
        }).catch(() => { if (!cancelled) stopLookup = startLookup(); });
        return;
      }

      stopLookup = startLookup();
    });

    return () => {
      unsubscribeAuth();
      stopLookup();
    };
  }, []);

  // Persist the hint whenever we learn what kind of user this is.
  useEffect(() => {
    if (loading || !userData) return;
    const isPortal = userData.dashboardType === 'parent' || userData.role === 'parent';
    const isStaff = userData.isAdmin || ['admin', 'staff', 'teacher', 'pro'].includes(userData.role)
      || Object.keys(userData.permissions || {}).length > 0;
    writeSessionHint(isPortal ? 'portal' : isStaff ? 'shell' : '');
  }, [loading, userData]);

  // Heresay follows whoever is signed in on this device, and forgets them on sign-out.
  useEffect(() => {
    if (loading) return;
    return identifyForHeresay(currentUser, userData);
  }, [loading, currentUser, userData]);

  // New audit entries record the signed-in person's staff id.
  useEffect(() => { setAuditActor(userData?.staffId || null); }, [userData?.staffId]);

  const value = {
    currentUser,
    userData,
    // The signed-in person ({ staffId, email, role, isAdmin, name, phone }; shared/person.mjs),
    // or null when their account belongs to no staff record (or it couldn't be read).
    person: userData?.person || null,
    loading
  };

  // Children always render: App.jsx shows the app-shell skeleton while `loading`
  // is true, instead of the blank page a withheld tree produced.
  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
