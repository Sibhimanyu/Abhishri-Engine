import { Spinner } from './Spinner';
import { useState, useEffect } from 'react';
import { doc, setDoc, deleteDoc, deleteField, serverTimestamp, collection, query, where, limit } from 'firebase/firestore';
import { getDoc, getDocs } from '../utils/firestoreRead';
import { firestore } from '../firebase';
import { Edit3, Save, X, UserMinus, UserCheck, UserX, Trash2 } from 'lucide-react';
import { calculateNakshatra } from '../utils/astrologyApi';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { notify, confirm } from '../ui/dialogs';
import { identityOf } from '../utils/identity';
import Button from '../ui/Button';
import { ProfileShell, EmptyState } from '../ui/Layout';
import StaffForm from './StaffDetails';
import { storePhoneFields } from '../utils/phoneFields';
import { isEmailOnlyAccess } from '../../../functions/src/shared/signInRules.mjs';
import { access as accessOf } from '../utils/access';
import { accessRoleOf, planRoleChange, effectiveAccess, appRoleFor, arattaiRoleFor } from '../utils/userAccess';
import { saveUserAccess } from '../utils/saveUserAccess';
import { deletionBlock } from '../utils/staffDeletion';

export default function StaffProfile({ uid, defaultName, onBack, canEdit }) {
  const { userData, currentUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editForm, setEditForm] = useState({
    email: '',
    name: defaultName || '',
    designation: '',
    phone: '',
    joiningDate: '',
    bloodGroup: '',
    worksInPreschool: false,
    worksInTuition: false,
    dob: '',
    birthTime: '',
    birthCity: '',
    nakshatra: '',
    tamilMonth: '',
    tamilDay: '',
    address: '',
    emergencyContact: ''
  });

  const isAdmin = accessOf(userData).isAdmin;
  const feesPerms = userData?.permissions?.fees_accounting || {};
  
  // They can view their own wallet if they have the perm and it's their profile
  const isOwnProfile = profile && currentUser?.email && profile.email?.toLowerCase() === currentUser.email.toLowerCase();
  const canViewOwnWallet = feesPerms.wallet_view_own && isOwnProfile;
  
  // Can they see the financials block?
  const canSeeFinancials = isAdmin || canViewOwnWallet;

  // status 'left' = has left the school; a missing status means active.
  const hasLeft = profile?.status === 'left';

  useEffect(() => {
    async function fetchStaffProfile() {
      try {
        const staffRef = doc(firestore, 'staff', uid);
        const snapshot = await getDoc(staffRef);
        
        let profileData = {
            email: '',
            name: defaultName || '',
            designation: 'Staff Member',
            phone: '',
            joiningDate: '',
            bloodGroup: '',
            worksInPreschool: false,
            worksInTuition: false,
            dob: '',
            birthTime: '',
            birthCity: '',
            nakshatra: '',
            tamilMonth: '',
            tamilDay: '',
            address: '',
            emergencyContact: '',
        };

        if (snapshot.exists()) {
          profileData = { ...profileData, ...snapshot.data() };
        }
        
        setProfile({ ...profileData, id: uid });
        
      } catch (err) {
        console.error('Failed to fetch staff profile:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchStaffProfile();
  }, [uid, defaultName]);

  // Admins and front office sign in with email only (shared/signInRules.mjs, enforced by the
  // server); their profile doesn't offer an Arattai code.
  const accessEmail = (profile?.email || '').toLowerCase().trim();
  const [access, setAccess] = useState({ email: null, data: null });
  useEffect(() => {
    if (!accessEmail || !isAdmin) return undefined;
    let live = true;
    getDoc(doc(firestore, 'allowed_users', accessEmail))
      .then((snap) => { if (live) setAccess({ email: accessEmail, data: snap.exists() ? snap.data() : null }); })
      .catch((err) => notify(`Couldn't read ${accessEmail}'s access: ${err.message}`, 'error'));
    return () => { live = false; };
  }, [accessEmail, isAdmin]);
  const emailKeyed = !!profile?.email && String(uid).toLowerCase() === profile.email.toLowerCase();
  const accessKnown = access.email === accessEmail;
  // Your own access is never changed from your own profile (you could lock yourself out).
  const accessState = !isAdmin || !accessKnown ? undefined : (!access.data ? 'none' : (isOwnProfile ? 'own' : 'doc'));
  // The email account's role; for someone with no email account, their Arattai role.
  const accessRole = emailKeyed ? accessRoleOf(access.data) : arattaiRoleFor(profile);

  useEffect(() => {
    if (profile) {
      setEditForm({
        email: profile.email || '',
        name: profile.name || defaultName || '',
        designation: profile.designation || '',
        phone: profile.phone || '',
        joiningDate: profile.joiningDate || '',
        bloodGroup: profile.bloodGroup || '',
        worksInPreschool: !!profile.worksInPreschool,
        worksInTuition: !!profile.worksInTuition,
        dob: profile.dob || '',
        birthTime: profile.birthTime || '',
        birthCity: profile.birthCity || '',
        nakshatra: profile.nakshatra || '',
        tamilMonth: profile.tamilMonth || '',
        tamilDay: profile.tamilDay || '',
        address: profile.address || '',
        emergencyContact: profile.emergencyContact || '',
        arattaiSignIn: profile.arattaiSignIn === true,
        accessRole
      });
    }
  }, [profile, isEditing, accessRole]);

  // Email-only follows the role picked while editing (the same rule the server enforces).
  const emailOnly = accessKnown && isEmailOnlyAccess(isEditing && access.data ? effectiveAccess(access.data, editForm.accessRole) : access.data);

  const handleSave = async () => {
    if (!editForm.name.trim()) {
      notify('Full Name is required.', 'error');
      return;
    }
    const phones = storePhoneFields({
      phone: { label: 'Phone number', value: editForm.phone, multiple: false },
    }, profile || {});
    if (phones.error) {
      notify(phones.error, 'error');
      return;
    }
    const { accessRole: pickedRole, ...staffForm } = editForm;
    const saved = { ...staffForm, ...phones.updates };
    const roleChange = isAdmin && !isOwnProfile && !hasLeft && emailKeyed && access.data ? planRoleChange(access.data, pickedRole) : null;
    const appRole = appRoleFor(pickedRole);
    try {
      setSaving(true);
      const emailLower = editForm.email.toLowerCase();
      const signInAllowed = !hasLeft && !emailOnly && editForm.arattaiSignIn === true && !!(editForm.phone || '').trim();
      
      // The role first: if it fails nothing else is saved. Same write and log as User Access.
      if (roleChange) {
        await saveUserAccess({
          email: accessEmail,
          displayName: access.data.displayName ?? editForm.name,
          ...roleChange,
          existing: access.data,
          performedBy: currentUser?.email,
        });
        setAccess({ email: accessEmail, data: { ...access.data, ...roleChange } });
      }

      const staffRef = doc(firestore, 'staff', uid);
      await setDoc(staffRef, {
        email: emailLower,
        name: editForm.name || '',
        designation: editForm.designation || '',
        phone: saved.phone || '',
        joiningDate: editForm.joiningDate || '',
        worksInPreschool: !!editForm.worksInPreschool,
        worksInTuition: !!editForm.worksInTuition,
        dob: editForm.dob || '',
        birthTime: editForm.birthTime || '',
        birthCity: editForm.birthCity || '',
        nakshatra: editForm.nakshatra || '',
        tamilMonth: editForm.tamilMonth || '',
        tamilDay: editForm.tamilDay || '',
        bloodGroup: editForm.bloodGroup || '',
        address: editForm.address || '',
        emergencyContact: editForm.emergencyContact || '',
        // Admin-only, and only for someone with a phone to send the code to.
        ...(isAdmin ? { arattaiSignIn: signInAllowed } : {}),
        // The Arattai account's role. With an email account it matches that account's role
        // (when teacher/staff); an admin/front-office email account has no Arattai sign-in.
        ...(isAdmin && appRole && (signInAllowed || profile?.appRole != null) ? { appRole } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });

      // Switching sign-in off is enforced by the server (revokeStaffAccess): it removes the
      // teacher's account record and ends their sessions.

      const changedFields = {};
      Object.keys(saved).forEach(key => {
        if ((profile?.[key] ?? '') !== saved[key]) {
          changedFields[key] = { from: profile?.[key] ?? null, to: saved[key] };
        }
      });

      setProfile({ ...profile, ...saved, ...(isAdmin && appRole && (signInAllowed || profile?.appRole != null) ? { appRole } : {}), ...(isAdmin ? { arattaiSignIn: signInAllowed } : { arattaiSignIn: profile?.arattaiSignIn === true }), id: uid });
      setIsEditing(false);

      if (Object.keys(changedFields).length > 0) {
        logAudit({
          action: 'STAFF_UPDATED',
          module: 'staff_directory',
          targetId: uid,
          targetName: editForm.name,
          performedBy: currentUser?.email,
          details: { changedFields }
        });
      }
    } catch (err) {
      console.error('Failed to update staff profile:', err);
      notify('Failed to update staff profile. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const [suggestingNakshatra, setSuggestingNakshatra] = useState(false);
  const handleSuggestNakshatra = async () => {
    if (!editForm.dob || !editForm.birthTime || !editForm.birthCity) {
      notify("Please enter Date of Birth, Time of Birth, and Birth City first.", 'error');
      return;
    }
    setSuggestingNakshatra(true);
    try {
      const result = await calculateNakshatra(editForm.dob, editForm.birthTime, editForm.birthCity);
      if (result.nakshatra) {
        setEditForm(prev => ({ 
          ...prev, 
          nakshatra: result.nakshatra, 
          tamilMonth: result.tamilMonth,
          tamilDay: result.tamilDay 
        }));
      } else {
        notify("Could not fetch a suggestion. Please check your inputs.", 'error');
      }
    } catch (err) {
      console.error(err);
      notify("Failed to get suggestion.", 'error');
    } finally {
      setSuggestingNakshatra(false);
    }
  };

  // Leaving keeps the record, wallet and expense history. The server (revokeStaffAccess)
  // removes their sign-in; sign-in with an Arattai code is switched off here too, so marking
  // them as returned later doesn't switch it back on by itself.
  const handleMarkLeft = async () => {
    const name = profile?.name || defaultName || 'this staff member';
    const ok = await confirm({
      title: `Mark ${name} as left?`,
      message: 'They can no longer sign in and drop out of staff lists. Their profile, wallet and expense history are kept. You can mark them as returned later.',
      confirmLabel: 'Mark as left',
      danger: true,
    });
    if (!ok) return;
    const by = identityOf(currentUser, userData).id;
    try {
      setSaving(true);
      await setDoc(doc(firestore, 'staff', uid), {
        status: 'left',
        leftAt: serverTimestamp(),
        leftBy: by,
        arattaiSignIn: false,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      logAudit({
        action: 'STAFF_MARKED_LEFT',
        module: 'staff_directory',
        targetId: uid,
        targetName: name,
        performedBy: currentUser?.email || by,
        details: { email: profile?.email || null, designation: profile?.designation || null }
      });
      setProfile(p => ({ ...p, status: 'left', leftBy: by, arattaiSignIn: false }));
      setIsEditing(false);
      notify(`${name} is marked as left.`, 'success');
    } catch (err) {
      console.error('Failed to mark staff as left:', err);
      notify("Couldn't mark them as left. Please try again.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReturned = async () => {
    const name = profile?.name || defaultName || 'this staff member';
    const ok = await confirm({
      title: `Mark ${name} as returned?`,
      message: 'They show in staff lists again. Sign-in stays off: edit the profile to allow it again if they need it.',
      confirmLabel: 'Mark as returned',
    });
    if (!ok) return;
    const by = identityOf(currentUser, userData).id;
    try {
      setSaving(true);
      await setDoc(doc(firestore, 'staff', uid), {
        status: deleteField(),
        leftAt: deleteField(),
        leftBy: deleteField(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      logAudit({
        action: 'STAFF_RETURNED',
        module: 'staff_directory',
        targetId: uid,
        targetName: name,
        performedBy: currentUser?.email || by,
        details: { email: profile?.email || null }
      });
      setProfile(p => ({ ...p, status: undefined, leftAt: undefined, leftBy: undefined }));
      notify(`${name} is marked as returned.`, 'success');
    } catch (err) {
      console.error('Failed to mark staff as returned:', err);
      notify("Couldn't mark them as returned. Please try again.", 'error');
    } finally {
      setSaving(false);
    }
  };

  // Deleting for good: only someone marked as left, with no money records and no admin
  // account (utils/staffDeletion.js). The server (revokeStaffAccess) removes their sign-in.
  const handleDelete = async () => {
    const name = profile?.name || defaultName || 'this staff member';
    const email = (profile?.email || '').toLowerCase().trim();
    try {
      setSaving(true);
      const expenses = collection(firestore, 'expenses');
      const checks = [query(expenses, where('staffId', '==', uid), limit(1))];
      if (email) checks.push(query(expenses, where('staffEmail', '==', email), limit(1)), query(expenses, where('createdBy', '==', email), limit(1)));
      const moneyRecords = (await Promise.all(checks.map((q) => getDocs(q)))).reduce((n, snap) => n + snap.size, 0);
      const block = deletionBlock({ profile, moneyRecords, adminAccount: accessKnown && accessRoleOf(access.data) === 'admin' });
      if (block) { notify(block, 'error'); return; }
      const ok = await confirm({
        title: `Delete ${name} permanently?`,
        message: 'Their staff record is removed for good and can\'t be brought back. Their old attendance entries stay stored but no longer show a name.',
        confirmLabel: 'Delete permanently',
        danger: true,
      });
      if (!ok) return;
      await deleteDoc(doc(firestore, 'staff', uid));
      logAudit({
        action: 'STAFF_DELETED',
        module: 'staff_directory',
        targetId: uid,
        targetName: name,
        performedBy: currentUser?.email || identityOf(currentUser, userData).id,
        details: { email: email || null, phone: profile?.phone || null, designation: profile?.designation || null, leftAt: profile?.leftAt || null }
      });
      notify(`${name} was deleted.`, 'success');
      onBack();
    } catch (err) {
      console.error('Failed to delete staff record:', err);
      notify(`Couldn't delete them: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full min-h-[50vh]">
        <Spinner />
      </div>
    );
  }

  if (!profile && !loading) {
    return (
      <EmptyState
        className="min-h-[50vh]"
        icon={UserX}
        title="Access Denied or Profile Not Found"
        hint="We couldn't load this profile. Your permissions may have been recently changed or revoked, or the profile no longer exists."
        action={<Button variant="primary" onClick={onBack}>Return to Directory</Button>}
      />
    );
  }

  const setField = (name, value) => setEditForm(prev => ({ ...prev, [name]: value }));
  // App access isn't on the staff record: it comes from their account (accessRole), in view mode too.
  const shown = isEditing ? editForm : { ...profile, accessRole };

  const actions = canEdit && (isEditing ? (
    <>
      {isAdmin && !hasLeft && <Button variant="danger" icon={UserMinus} onClick={handleMarkLeft} disabled={saving}>Mark as left</Button>}
      <Button icon={X} onClick={() => setIsEditing(false)} disabled={saving}>Cancel</Button>
      <Button variant="primary" icon={Save} onClick={handleSave} loading={saving} className="min-w-[140px]">{saving ? 'Saving...' : 'Save Changes'}</Button>
    </>
  ) : (
    <>
      {isAdmin && hasLeft && <Button variant="danger" icon={Trash2} onClick={handleDelete} disabled={saving}>Delete permanently</Button>}
      {isAdmin && hasLeft && <Button icon={UserCheck} onClick={handleMarkReturned} disabled={saving}>Mark as returned</Button>}
      <Button icon={Edit3} onClick={() => setIsEditing(true)}>Edit Profile</Button>
    </>
  ));

  return (
    <ProfileShell
      onBack={onBack}
      backDisabled={saving}
      actions={actions || null}
    >
      <StaffForm
        mode={isEditing ? 'edit' : 'view'}
        values={shown}
        onChange={setField}
        isAdmin={isAdmin}
        hasLeft={hasLeft}
        emailOnly={emailOnly}
        emailKeyed={emailKeyed}
        accessState={accessState}
        canSeeFinancials={canSeeFinancials}
        onSuggest={handleSuggestNakshatra}
        suggesting={suggestingNakshatra}
      />
      {!isEditing && (
        <div className="text-right">
          <p className="text-xs text-brand-text-dim italic">
            Last Updated: {profile.updatedAt ? new Date(profile.updatedAt?.toMillis ? profile.updatedAt.toMillis() : profile.updatedAt).toLocaleString() : 'Never'}
          </p>
        </div>
      )}
    </ProfileShell>
  );
}
