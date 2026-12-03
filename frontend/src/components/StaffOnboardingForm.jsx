import { localKey } from '../utils/reportUtils';
import React, { useState } from 'react';
import { doc, setDoc, serverTimestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { UserPlus, Save, X } from 'lucide-react';
import { calculateNakshatra } from '../utils/astrologyApi';
import { notify } from '../ui/dialogs';
import Button from '../ui/Button';
import { ProfileShell } from '../ui/Layout';
import StaffForm from './StaffDetails';
import { planStaffOnboarding } from '../utils/staffOnboarding';
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';

// `prefill` ({ email, name }) starts the form for someone who asked for access (Settings > Users).
export default function StaffOnboardingForm({ onBack, onSuccess, prefill }) {
  const { currentUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    signInEmail: !!prefill?.email,
    signInArattai: !prefill?.email,
    accessRole: 'teacher',
    email: prefill?.email || '',
    name: prefill?.name || '',
    designation: '',
    phone: '',
    dob: '',
    birthTime: '',
    birthCity: '',
    nakshatra: '',
    tamilMonth: '',
    tamilDay: '',
    joiningDate: localKey(new Date()),
    bloodGroup: '',
    worksInPreschool: false,
    worksInTuition: false,
    address: '',
    emergencyContact: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    let plan;
    try {
      setSaving(true);
      // Mobiles that already sign in with an Arattai code: each teacher needs their own.
      const signInPhones = {};
      if (formData.signInArattai) {
        const snap = await getDocs(query(collection(firestore, 'staff'), where('arattaiSignIn', '==', true)));
        snap.docs.forEach(d => {
          const s = d.data();
          const p = s.status !== 'left' && normalizePhone(s.phone);
          if (p) signInPhones[p] = s.name || 'Another staff member';
        });
      }
      // An email already on a staff record is that person: each person has one record.
      const emailTakenBy = {};
      const email = String(formData.email || '').trim().toLowerCase();
      if (email) {
        const snap = await getDocs(query(collection(firestore, 'staff'), where('email', '==', email)));
        snap.docs.forEach(d => { emailTakenBy[email] = d.data().name || 'Another staff member'; });
      }
      plan = planStaffOnboarding(formData, { newId: doc(collection(firestore, 'staff')).id, signInPhones, emailTakenBy });
    } catch (err) {
      setSaving(false);
      notify(err, 'error');
      return;
    }
    if (plan.error) {
      setSaving(false);
      notify(plan.error, 'error');
      return;
    }

    try {
      const staffId = plan.staffId;
      let nakshatraToSave = formData.nakshatra;
      let tamilMonthToSave = formData.tamilMonth;
      let tamilDayToSave = formData.tamilDay;
      // If dob, birthTime, and birthCity are provided, and nakshatra is not already set, fetch it.
      if (formData.dob && formData.birthTime && formData.birthCity && !nakshatraToSave) {
        const result = await calculateNakshatra(formData.dob, formData.birthTime, formData.birthCity);
        if (result.nakshatra) {
          nakshatraToSave = result.nakshatra;
          tamilMonthToSave = result.tamilMonth;
          tamilDayToSave = result.tamilDay;
        }
      }

      // 1. Create Staff Profile
      await setDoc(doc(firestore, 'staff', staffId), {
        ...plan.staff,
        designation: plan.staff.designation || 'Staff Member',
        nakshatra: nakshatraToSave,
        tamilMonth: tamilMonthToSave,
        tamilDay: tamilDayToSave,
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Their sign-in accounts are made by the server from the record: the email account now
      // (staffAccessTrigger), an Arattai-code account on first sign-in.
      logAudit({
        action: 'STAFF_ONBOARDED',
        module: 'staff_directory',
        targetId: staffId,
        targetName: formData.name,
        staffId,
        performedBy: currentUser?.email,
        details: { role: plan.staff.appRole || null, signInEmail: !!formData.signInEmail, signInArattai: !!formData.signInArattai, designation: formData.designation, worksInPreschool: formData.worksInPreschool, worksInTuition: formData.worksInTuition }
      });

      notify('Staff member registered successfully!', 'success');
      if (onSuccess) {
        onSuccess(staffId, plan.staff.name);
      } else {
        onBack();
      }
    } catch (err) {
      console.error('Error during staff onboarding:', err);
      notify('Failed to register staff member. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const [suggestingNakshatra, setSuggestingNakshatra] = useState(false);
  const handleSuggestNakshatra = async (isAuto = false) => {
    if (typeof isAuto !== 'boolean') isAuto = false;

    if (!formData.dob || !formData.birthTime || !formData.birthCity) {
      if (!isAuto) notify("Please enter Date of Birth, Time of Birth, and Birth City first.", 'error');
      return;
    }
    setSuggestingNakshatra(true);
    try {
      const result = await calculateNakshatra(formData.dob, formData.birthTime, formData.birthCity);
      if (result.nakshatra) {
        setFormData(prev => ({ 
          ...prev, 
          nakshatra: result.nakshatra, 
          tamilMonth: result.tamilMonth,
          tamilDay: result.tamilDay 
        }));
      } else {
        if (!isAuto) notify("Could not fetch a suggestion. Please check your inputs.", 'error');
      }
    } catch (err) {
      console.error(err);
      if (!isAuto) notify("Failed to get suggestion.", 'error');
    } finally {
      setSuggestingNakshatra(false);
    }
  };

  React.useEffect(() => {
    if (formData.dob && formData.birthTime && formData.birthCity && formData.birthCity.length >= 3) {
      const timer = setTimeout(() => {
        handleSuggestNakshatra(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [formData.dob, formData.birthTime, formData.birthCity]);

  const setField = (name, value) => setFormData(prev => ({ ...prev, [name]: value }));

  return (
    <ProfileShell
      as="form"
      id="staff-onboarding-form"
      onSubmit={handleSubmit}
      backLabel="Cancel Onboarding"
      onBack={onBack}
      backDisabled={saving}
      title="New Staff Onboarding"
      titleIcon={UserPlus}
      actions={
        <>
          <Button icon={X} onClick={onBack} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" icon={Save} loading={saving} form="staff-onboarding-form">
            {saving ? 'Processing...' : 'Complete Onboarding'}
          </Button>
        </>
      }
    >
      <StaffForm mode="create" values={formData} onChange={setField} onSuggest={handleSuggestNakshatra} suggesting={suggestingNakshatra} />
    </ProfileShell>
  );
}
