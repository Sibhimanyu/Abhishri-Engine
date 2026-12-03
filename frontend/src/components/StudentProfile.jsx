import { Spinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { getDoc } from '../utils/firestoreRead';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { ArrowLeft, Edit3, MapPin, Phone, User, Users, HeartPulse, FileText, AlertTriangle, Save, X, UserCheck, Star, Loader, CircleSlash2, RotateCcw, Smartphone } from 'lucide-react';
import { isDiscontinued, getDiscontinuationDate } from '../utils/reportUtils';
import { calculateNakshatra, TAMIL_NATCHATRAMS, TAMIL_MONTHS } from '../utils/astrologyApi';
import { phonesIn, hasPortalAccess, formatPhones } from '../../../functions/src/shared/phone.mjs';
import PhoneField from '../ui/PhoneField';
import { storePhoneFields } from '../utils/phoneFields';
import StudentRemarks from './StudentRemarks';
import { useReportClasses } from '../utils/useReportClasses';
import { notify, confirm } from '../ui/dialogs';

const setParentPortalAccess = httpsCallable(functions, 'setParentPortalAccess');

/**
 * Whether this parent can sign in to the parent portal, and (for admins) the switch
 * to remove or restore that. Removing keeps the number on the record; only sign-in
 * stops, from the parent's very next request (functions/src/students/portal.js).
 */
function ParentPortalAccess({ student, role, isAdmin, onChange }) {
  const [busy, setBusy] = useState(false);
  const label = role === 'father' ? 'Father' : 'Mother';
  const hasNumber = phonesIn(student[`${role}Phone`]).length > 0;
  const allowed = hasPortalAccess(student, role);

  const toggle = async () => {
    if (allowed && !(await confirm({ message: `Remove ${label.toLowerCase()}'s access to the parent portal? Their number stays on the record, but they won't be able to sign in until you allow it again.`, confirmLabel: 'Remove', danger: true }))) return;
    setBusy(true);
    try {
      const { data } = await setParentPortalAccess({ studentId: student.id, role, allowed: !allowed });
      onChange(data);
    } catch (err) {
      console.error('Failed to change parent portal access:', err);
      notify(`Couldn't change portal access: ${err.message || 'please try again.'}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const status = !hasNumber
    ? { text: 'No mobile number, so no portal sign-in', cls: 'text-brand-text-dim' }
    : allowed
      ? { text: 'Can sign in to the parent portal', cls: 'text-green-600 dark:text-green-400' }
      : { text: 'Parent portal access removed', cls: 'text-red-600 dark:text-red-400' };

  return (
    <div className="flex items-center justify-between gap-3 mt-3 text-xs">
      <span className={`flex items-center gap-1.5 font-semibold ${status.cls}`}><Smartphone size={12} /> {status.text}</span>
      {isAdmin && (hasNumber || !allowed) && (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className={`shrink-0 px-2.5 py-1 rounded-md font-bold border transition-colors disabled:opacity-50 ${allowed ? 'border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10' : 'border-green-500/30 text-green-600 dark:text-green-400 hover:bg-green-500/10'}`}
        >
          {busy ? 'Saving...' : allowed ? 'Remove access' : 'Allow access'}
        </button>
      )}
    </div>
  );
}

export default function StudentProfile({ studentId, studentType, onBack, canEdit }) {
  const { currentUser, userData } = useAuth();
  const isAdmin = !!(userData?.isAdmin || userData?.role === 'admin');
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggestingNakshatra, setSuggestingNakshatra] = useState(false);
  const [isDiscontinueOpen, setIsDiscontinueOpen] = useState(false);
  const [savingEnrollment, setSavingEnrollment] = useState(false);
  const [discontinueForm, setDiscontinueForm] = useState({ effectiveDate: '', reason: '', notes: '', waiveFinalMonth: false });
  
  const reportClasses = useReportClasses();

  const [editForm, setEditForm] = useState({
    name: '',
    studentType: 'preschool',
    admissionForClass: '',
    reportClass: '',
    dob: '',
    birthTime: '',
    birthCity: '',
    nakshatra: '',
    tamilMonth: '',
    tamilDay: '',
    gender: '',
    aadhaarNo: '',
    enrollmentDate: '',
    appNumber: '',
    ageAsOfJune: '',
    caste: '',
    religion: '',
    nationality: '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    motherName: '',
    motherOccupation: '',
    motherPhone: '',
    motherEmail: '',
    fatherName: '',
    fatherOccupation: '',
    fatherPhone: '',
    fatherEmail: '',
    allergiesList: '',
    medicalConditions: '',
    physicianName: '',
    physicianPhone: '',
    emergencyContactName: '',
    emergencyRelationship: '',
    emergencyPhone: '',
    pickup1Name: '',
    pickup1Rel: '',
    hasSiblings: false,
    sibling1Name: '',
    sibling1Detail: ''
  });

  useEffect(() => {
    async function fetchStudent() {
      try {
        const directoryPath = studentType === 'preschool' ? 'preschool_directory' : 'tuition_directory';
        const docRef = doc(firestore, 'students', studentId);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          setStudent({ id: snap.id, ...snap.data() });
        }
      } catch (err) {
        console.error('Failed to fetch student profile:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchStudent();
  }, [studentId, studentType]);

  useEffect(() => {
    if (student) {
      setEditForm({
        name: student.name || '',
        studentType: student.studentType || 'preschool',
        admissionForClass: student.admissionForClass || '',
        reportClass: student.reportClass || '',
        dob: student.dob || '',
        birthTime: student.birthTime || '',
        birthCity: student.birthCity || '',
        nakshatra: student.nakshatra || '',
        tamilMonth: student.tamilMonth || '',
        tamilDay: student.tamilDay || '',
        gender: student.gender || '',
        aadhaarNo: student.aadhaarNo || '',
        enrollmentDate: student.enrollmentDate || '',
        appNumber: student.appNumber || '',
        ageAsOfJune: student.ageAsOfJune || '',
        caste: student.caste || '',
        religion: student.religion || '',
        nationality: student.nationality || '',
        address: student.address || '',
        city: student.city || '',
        state: student.state || '',
        pinCode: student.pinCode || '',
        motherName: student.motherName || '',
        motherOccupation: student.motherOccupation || '',
        motherPhone: student.motherPhone || '',
        motherEmail: student.motherEmail || '',
        fatherName: student.fatherName || '',
        fatherOccupation: student.fatherOccupation || '',
        fatherPhone: student.fatherPhone || '',
        fatherEmail: student.fatherEmail || '',
        allergiesList: student.allergiesList || '',
        medicalConditions: student.medicalConditions || '',
        physicianName: student.physicianName || '',
        physicianPhone: student.physicianPhone || '',
        emergencyContactName: student.emergencyContactName || '',
        emergencyRelationship: student.emergencyRelationship || '',
        emergencyPhone: student.emergencyPhone || '',
        pickup1Name: student.pickup1Name || '',
        pickup1Rel: student.pickup1Rel || '',
        hasSiblings: student.hasSiblings || false,
        sibling1Name: student.sibling1Name || '',
        sibling1Detail: student.sibling1Detail || ''
      });
    }
  }, [student, isEditing]);

  const handleSave = async () => {
    if (!editForm.name.trim()) {
      notify('Student Name is required.', 'error');
      return;
    }
    const phones = storePhoneFields({
      motherPhone: { label: "Mother's phone", value: editForm.motherPhone, multiple: true },
      fatherPhone: { label: "Father's phone", value: editForm.fatherPhone, multiple: true },
      physicianPhone: { label: 'Physician phone', value: editForm.physicianPhone, multiple: false },
      emergencyPhone: { label: 'Emergency phone', value: editForm.emergencyPhone, multiple: true },
    }, student || {});
    if (phones.error) {
      notify(phones.error, 'error');
      return;
    }
    const toSave = { ...editForm, ...phones.updates };
    try {
      setSaving(true);
      const directoryPath = studentType === 'preschool' ? 'preschool_directory' : 'tuition_directory';
      const docRef = doc(firestore, 'students', studentId);

      const changedFields = {};
      Object.keys(toSave).forEach(key => {
        if ((student?.[key] ?? '') !== toSave[key]) {
          changedFields[key] = { from: student?.[key] ?? null, to: toSave[key] };
        }
      });

      await updateDoc(docRef, toSave);
      // Merge rather than replace: the document carries fields this form doesn't edit
      // (enrollmentStatus, discontinuation, financialSummary) and replacing would drop
      // them from the view until the next reload.
      setStudent(prev => ({ ...prev, id: studentId, ...toSave }));
      setIsEditing(false);

      if (Object.keys(changedFields).length > 0) {
        logAudit({
          action: 'STUDENT_UPDATED',
          module: 'student_directory',
          targetId: studentId,
          targetName: toSave.name,
          performedBy: currentUser?.email,
          details: { changedFields }
        });
      }
    } catch (err) {
      console.error('Failed to update student profile:', err);
      notify('Failed to update student profile. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // The class list, plus the student's own class if it has since been removed from it.
  const classOptions = editForm.reportClass && !reportClasses.includes(editForm.reportClass)
    ? [...reportClasses, editForm.reportClass]
    : reportClasses;

  const studentLeft = isDiscontinued(student);
  const exitDate = getDiscontinuationDate(student);

  const openDiscontinueModal = () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    setDiscontinueForm({ effectiveDate: iso, reason: '', notes: '', waiveFinalMonth: false });
    setIsDiscontinueOpen(true);
  };

  /**
   * Discontinue = mark as left, never delete. The record, its ledger and its payment
   * history stay intact; what changes is that fees stop accruing after the exit month
   * (see functions/src/shared/enrollment.mjs) and the student drops off active rolls.
   */
  const handleDiscontinue = async () => {
    if (!discontinueForm.effectiveDate) {
      notify('Please set the last attending date.', 'error');
      return;
    }
    if (!discontinueForm.reason) {
      notify('Please select a reason.', 'error');
      return;
    }
    try {
      setSavingEnrollment(true);
      const record = {
        effectiveDate: discontinueForm.effectiveDate,
        reason: discontinueForm.reason,
        notes: discontinueForm.notes || '',
        waiveFinalMonth: !!discontinueForm.waiveFinalMonth,
        recordedBy: currentUser?.email || null,
        recordedAt: new Date().toISOString()
      };
      await updateDoc(doc(firestore, 'students', studentId), {
        enrollmentStatus: 'discontinued',
        discontinuation: record
      });
      setStudent(prev => ({ ...prev, enrollmentStatus: 'discontinued', discontinuation: record }));
      setIsDiscontinueOpen(false);

      logAudit({
        action: 'STUDENT_DISCONTINUED',
        module: 'student_directory',
        targetId: studentId,
        targetName: student?.name,
        performedBy: currentUser?.email,
        details: record
      });
    } catch (err) {
      console.error('Failed to discontinue student:', err);
      notify('Failed to discontinue this student. Please try again.', 'error');
    } finally {
      setSavingEnrollment(false);
    }
  };

  const handleReEnroll = async () => {
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (!(await confirm(
      `Re-enroll ${student?.name}? Fees start again from the current month. ` +
      `Months between their exit month and this one are not charged.`
    ))) return;
    try {
      setSavingEnrollment(true);
      const previous = student?.discontinuation || null;
      // Keep the departure on file: a student who leaves and returns should still show
      // why they left the first time. The archived entry is also what skips the months
      // spent away (see billingSchedule in functions/src/shared/enrollment.mjs), keyed
      // off reEnrolledOn: a LOCAL calendar day, because the ISO timestamp is UTC and
      // just after midnight IST it still reads as the previous day (or month).
      const archived = previous
        ? { ...previous, reEnrolledOn: todayKey, reEnrolledAt: today.toISOString(), reEnrolledBy: currentUser?.email || null }
        : null;
      const update = {
        enrollmentStatus: 'active',
        discontinuation: null
      };
      if (archived) update.discontinuationHistory = arrayUnion(archived);

      await updateDoc(doc(firestore, 'students', studentId), update);
      setStudent(prev => ({
        ...prev,
        enrollmentStatus: 'active',
        discontinuation: null,
        discontinuationHistory: [...(prev?.discontinuationHistory || []), ...(archived ? [archived] : [])]
      }));

      logAudit({
        action: 'STUDENT_REENROLLED',
        module: 'student_directory',
        targetId: studentId,
        targetName: student?.name,
        performedBy: currentUser?.email,
        details: { previousDiscontinuation: previous }
      });
    } catch (err) {
      console.error('Failed to re-enroll student:', err);
      notify('Failed to re-enroll this student. Please try again.', 'error');
    } finally {
      setSavingEnrollment(false);
    }
  };

  const handleSuggestNakshatra = async (isAuto = false) => {
    if (typeof isAuto !== 'boolean') isAuto = false;

    if (!editForm.dob || !editForm.birthTime || !editForm.birthCity) {
      if (!isAuto) notify("Please enter Date of Birth, Time of Birth, and Birth City first.", 'error');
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
    if (editForm.dob && editForm.birthTime && editForm.birthCity && editForm.birthCity.length >= 3) {
      const timer = setTimeout(() => {
        handleSuggestNakshatra(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [editForm.dob, editForm.birthTime, editForm.birthCity]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full min-h-[50vh]">
        <Spinner />
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-12">
        <h3 className="text-xl font-bold text-brand-text mb-2">Student Not Found</h3>
        <button onClick={onBack} className="text-brand-primary hover:underline">Go Back</button>
      </div>
    );
  }

  const inputClass = "w-full bg-brand-bg border border-brand-card-border rounded-lg px-3 py-1.5 text-brand-text text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary transition-all";

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      {/* Header / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button 
          onClick={onBack}
          disabled={saving}
          className="flex items-center gap-2 text-brand-text-dim hover:text-brand-text transition-colors font-medium bg-black/5 dark:bg-white/5 px-3 py-2 whitespace-nowrap rounded-lg disabled:opacity-50"
        >
          <ArrowLeft size={18} /> <span className="sm:hidden">Back</span><span className="hidden sm:inline">Back to Directory</span>
        </button>
        {canEdit && (
          <div className="flex items-center gap-2">
            {isEditing ? (
              <>
                <button 
                  onClick={() => setIsEditing(false)}
                  disabled={saving}
                  className="flex items-center gap-1.5 whitespace-nowrap bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 rounded-md font-medium text-sm transition-colors text-brand-text shadow-sm disabled:opacity-50"
                >
                  <X size={16} /> Cancel
                </button>
                <button 
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-1.5 whitespace-nowrap bg-brand-primary hover:bg-brand-primary-hover text-white px-4 py-2 rounded-md font-bold text-sm transition-colors shadow-sm disabled:opacity-50"
                >
                  {saving ? (
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  ) : (
                    <Save size={16} />
                  )}
                  Save Changes
                </button>
              </>
            ) : (
              <>
                {studentLeft ? (
                  <button
                    onClick={handleReEnroll}
                    disabled={savingEnrollment}
                    className="flex items-center gap-2 bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 rounded-md font-medium text-sm transition-colors text-brand-text shadow-sm disabled:opacity-50"
                  >
                    <RotateCcw size={16} /> Re-enroll
                  </button>
                ) : (
                  <button
                    onClick={openDiscontinueModal}
                    disabled={savingEnrollment}
                    className="flex items-center gap-2 bg-brand-bg border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 px-4 py-2 rounded-md font-medium text-sm transition-colors shadow-sm disabled:opacity-50"
                  >
                    <CircleSlash2 size={16} /> Discontinue
                  </button>
                )}
                <button 
                  onClick={() => setIsEditing(true)}
                  className="flex items-center gap-2 bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 rounded-md font-medium text-sm transition-colors text-brand-text shadow-sm"
                >
                  <Edit3 size={16} /> Edit Profile
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {studentLeft && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 mb-6 flex flex-col sm:flex-row sm:items-start gap-3">
          <CircleSlash2 size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold text-amber-700 dark:text-amber-400">
              Discontinued{exitDate ? ` · last day ${exitDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
            </p>
            <p className="text-brand-text-dim mt-0.5">
              {student.discontinuation?.reason || 'No reason recorded'}
              {student.discontinuation?.notes ? ` — ${student.discontinuation.notes}` : ''}
            </p>
            <p className="text-brand-text-dim text-xs mt-1">
              Fees stop accruing {student.discontinuation?.waiveFinalMonth ? 'from the exit month' : 'after the exit month'}.
              {student.discontinuation?.recordedBy ? ` Recorded by ${student.discontinuation.recordedBy}.` : ''}
            </p>
          </div>
        </div>
      )}

      {/* Hero Card */}
      <div className="bg-brand-card border border-brand-card-border rounded-2xl p-8 mb-8 shadow-sm flex flex-col md:flex-row items-center md:items-start gap-8">
        <div className="w-32 h-32 rounded-3xl bg-gradient-to-tr from-brand-secondary/20 to-brand-primary/20 text-brand-text flex items-center justify-center font-bold text-5xl shadow-inner border border-brand-card-border shrink-0">
          {((isEditing ? editForm.name : student.name) || 'S').charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 w-full text-center md:text-left">
          {isEditing ? (
            <div className="space-y-4 max-w-xl">
              <div>
                <label className="text-xs font-bold text-brand-text-dim uppercase block mb-1">Student Name</label>
                <input 
                  type="text" 
                  value={editForm.name} 
                  onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                  className={`${inputClass} text-lg font-bold`}
                  placeholder="Enter Name"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-brand-text-dim uppercase block mb-1">Wing</label>
                  <select
                    value={editForm.studentType}
                    onChange={e => setEditForm({ ...editForm, studentType: e.target.value, admissionForClass: '' })}
                    className={inputClass}
                  >
                    <option value="preschool">Preschool</option>
                    <option value="tuition">Tuition</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-brand-text-dim uppercase block mb-1">Admitted For</label>
                  {editForm.studentType === 'preschool' ? (
                    <select
                      value={editForm.admissionForClass}
                      onChange={e => setEditForm({ ...editForm, admissionForClass: e.target.value })}
                      className={inputClass}
                    >
                      <option value="">Select Class</option>
                      <option value="Playgroup">Playgroup</option>
                      <option value="Nursery">Nursery</option>
                      <option value="LKG">LKG</option>
                      <option value="UKG">UKG</option>
                    </select>
                  ) : (
                    <select
                      value={editForm.admissionForClass}
                      onChange={e => setEditForm({ ...editForm, admissionForClass: e.target.value })}
                      className={inputClass}
                    >
                      <option value="">Select Grade</option>
                      <option value="Class 1">Class 1</option>
                      <option value="Class 2">Class 2</option>
                      <option value="Class 3">Class 3</option>
                      <option value="Class 4">Class 4</option>
                      <option value="Class 5">Class 5</option>
                      <option value="Class 6">Class 6</option>
                      <option value="Class 7">Class 7</option>
                      <option value="Class 8">Class 8</option>
                      <option value="Class 9">Class 9</option>
                      <option value="Class 10">Class 10</option>
                    </select>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-brand-text-dim uppercase block mb-1">Class</label>
                  <select
                    value={editForm.reportClass}
                    onChange={e => setEditForm({ ...editForm, reportClass: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">No class</option>
                    {classOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <p className="text-xs text-brand-text-dim mt-1">Lets teachers mark attendance one class at a time. Staff only; parents don't see it.</p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-4xl font-extrabold text-brand-text tracking-tight mb-3">{student.name}</h1>
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                  (student.studentType || 'preschool') === 'preschool' 
                    ? 'bg-brand-secondary/10 text-brand-secondary' 
                    : 'bg-yellow-500/10 text-yellow-600'
                }`}>
                  {student.studentType || 'preschool'}
                </span>
                {studentLeft && (
                  <span className="bg-amber-500/15 text-amber-700 dark:text-amber-400 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                    Discontinued
                  </span>
                )}
                <span className="bg-black/5 dark:bg-white/5 text-brand-text-dim px-3 py-1 rounded-full text-xs font-mono">
                  UID: {student.id.slice(-8).toUpperCase()}
                </span>
                {student.reportClass && (
                  <span className="bg-black/5 dark:bg-white/5 text-brand-text-dim px-3 py-1 rounded-full text-xs font-semibold">
                    Class: {student.reportClass}
                  </span>
                )}
                {student.admissionForClass && (
                  <span className="bg-black/5 dark:bg-white/5 text-brand-text-dim px-3 py-1 rounded-full text-xs font-semibold">
                    Admitted for: {student.admissionForClass}
                  </span>
                )}
                {student.appNumber && (
                  <span className="bg-brand-primary/10 text-brand-primary px-3 py-1 rounded-full text-xs font-semibold">
                    App No: {student.appNumber}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Profile Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Personal Info */}
        <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl">
          <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
            <User size={20} className="text-brand-text-dim" /> Personal Details
          </h3>
          {isEditing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Date of Birth</label>
                <input type="date" value={editForm.dob} onChange={e => setEditForm({...editForm, dob: e.target.value})} className={inputClass} />
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Time of Birth</label>
                <input type="time" value={editForm.birthTime} onChange={e => setEditForm({...editForm, birthTime: e.target.value})} className={inputClass} />
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Birth City</label>
                <input type="text" value={editForm.birthCity} onChange={e => setEditForm({...editForm, birthCity: e.target.value})} className={inputClass} placeholder="e.g. Chennai"/>
              </div>

              {/* Astrological Details Block */}
              <div className="col-span-1 sm:col-span-2 md:col-span-3 bg-yellow-500/5 border border-yellow-500/20 rounded-xl p-4 mt-2">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-sm font-semibold text-brand-text flex items-center gap-2">
                    <Star size={16} className="text-yellow-500"/>
                    Astrological Details
                  </h4>
                  <button 
                    type="button"
                    onClick={handleSuggestNakshatra}
                    disabled={suggestingNakshatra}
                    className="flex items-center justify-center gap-1 bg-yellow-500 text-white hover:bg-yellow-600 px-4 py-2 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 shadow-sm"
                  >
                    {suggestingNakshatra ? <Loader size={14} className="animate-spin" /> : <Star size={14} />} Suggest Details
                  </button>
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Tamil Natchatram</label>
                    <select 
                      value={editForm.nakshatra} 
                      onChange={e => setEditForm({...editForm, nakshatra: e.target.value})} 
                      className={inputClass} 
                    >
                      <option value="">Select Nakshatra</option>
                      {TAMIL_NATCHATRAMS.map(n => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Tamil Month</label>
                    <select 
                      value={editForm.tamilMonth} 
                      onChange={e => setEditForm({...editForm, tamilMonth: e.target.value})} 
                      className={inputClass} 
                    >
                      <option value="">Select Month</option>
                      {TAMIL_MONTHS.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Tamil Day</label>
                    <select 
                      value={editForm.tamilDay} 
                      onChange={e => setEditForm({...editForm, tamilDay: e.target.value})} 
                      className={inputClass} 
                    >
                      <option value="">Select Day</option>
                      {Array.from({ length: 32 }, (_, i) => i + 1).map(d => (
                        <option key={d} value={d.toString()}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              {/* End Astrological Details Block */}

              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Age as of June</label>
                <input type="text" value={editForm.ageAsOfJune} onChange={e => setEditForm({...editForm, ageAsOfJune: e.target.value})} className={inputClass} placeholder="e.g. 2 Years 10 Months" />
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Gender</label>
                <select value={editForm.gender} onChange={e => setEditForm({...editForm, gender: e.target.value})} className={inputClass}>
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Aadhaar No</label>
                <input type="text" value={editForm.aadhaarNo} onChange={e => setEditForm({...editForm, aadhaarNo: e.target.value})} className={inputClass} placeholder="12-digit number"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Nationality</label>
                <input type="text" value={editForm.nationality} onChange={e => setEditForm({...editForm, nationality: e.target.value})} className={inputClass} placeholder="e.g. Indian"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Religion</label>
                <input type="text" value={editForm.religion} onChange={e => setEditForm({...editForm, religion: e.target.value})} className={inputClass} placeholder="e.g. Hindu"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Caste</label>
                <input type="text" value={editForm.caste} onChange={e => setEditForm({...editForm, caste: e.target.value})} className={inputClass} placeholder="e.g. BC"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Enrollment Date</label>
                <input type="date" value={editForm.enrollmentDate} onChange={e => setEditForm({...editForm, enrollmentDate: e.target.value})} className={inputClass} />
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Application No</label>
                <input type="text" value={editForm.appNumber} onChange={e => setEditForm({...editForm, appNumber: e.target.value})} className={inputClass} />
              </div>
              <div className="col-span-1 sm:col-span-2 mt-2">
                <label className="text-brand-text-dim text-xs block mb-1">Street Address</label>
                <input type="text" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} className={inputClass} placeholder="Address"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">City</label>
                <input type="text" value={editForm.city} onChange={e => setEditForm({...editForm, city: e.target.value})} className={inputClass} placeholder="City"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">State</label>
                <input type="text" value={editForm.state} onChange={e => setEditForm({...editForm, state: e.target.value})} className={inputClass} placeholder="State"/>
              </div>
              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Pin Code</label>
                <input type="text" value={editForm.pinCode} onChange={e => setEditForm({...editForm, pinCode: e.target.value})} className={inputClass} placeholder="Pin Code"/>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-2 text-sm">
              <div><p className="text-brand-text-dim text-xs">Date of Birth</p><p className="font-medium text-brand-text">{student.dob || 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Time & Place of Birth</p><p className="font-medium text-brand-text">{(student.birthTime || student.birthCity) ? `${student.birthTime || ''} ${student.birthCity ? `(${student.birthCity})` : ''}` : 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Tamil Natchatram</p><p className="font-medium text-brand-text">{student.nakshatra || 'N/A'}</p></div>
              
              <div><p className="text-brand-text-dim text-xs">Tamil Birthday</p><p className="font-medium text-brand-text">{(student.tamilMonth && student.tamilDay) ? `${student.tamilMonth} ${student.tamilDay}` : 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Age (As of June)</p><p className="font-medium text-brand-text">{student.ageAsOfJune || 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Gender</p><p className="font-medium text-brand-text">{student.gender || 'N/A'}</p></div>
              
              <div><p className="text-brand-text-dim text-xs">Aadhaar No</p><p className="font-medium text-brand-text">{student.aadhaarNo || 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Nationality</p><p className="font-medium text-brand-text">{student.nationality || 'N/A'}</p></div>
              <div><p className="text-brand-text-dim text-xs">Religion & Caste</p><p className="font-medium text-brand-text">{(student.religion || student.caste) ? `${student.religion || ''} ${student.caste ? `(${student.caste})` : ''}` : 'N/A'}</p></div>
              
              <div><p className="text-brand-text-dim text-xs">Enrollment Date</p><p className="font-medium text-brand-text">{student.enrollmentDate || 'N/A'}</p></div>
              
              <div className="col-span-3 mt-2 border-t border-brand-card-border pt-4">
                <p className="text-brand-text-dim text-xs flex items-center gap-1 mb-1"><MapPin size={12}/> Address</p>
                <p className="font-medium text-brand-text leading-snug">
                  {student.address || 'N/A'}
                  {(student.city || student.state || student.pinCode) && <br/>}
                  {[student.city, student.state, student.pinCode].filter(Boolean).join(', ')}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Parents Details */}
        <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl flex flex-col h-full">
          <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
            <Users size={20} className="text-brand-text-dim" /> Family Information
          </h3>
          {isEditing ? (
            <div className="space-y-6 text-sm flex-1">
              {/* Mother Details */}
              <div className="space-y-3">
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider">Mother</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Name</label>
                    <input type="text" value={editForm.motherName} onChange={e => setEditForm({...editForm, motherName: e.target.value})} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Occupation</label>
                    <input type="text" value={editForm.motherOccupation} onChange={e => setEditForm({...editForm, motherOccupation: e.target.value})} className={inputClass} />
                  </div>
                  <PhoneField
                    label="Phone"
                    multiple
                    value={editForm.motherPhone}
                    onChange={v => setEditForm({...editForm, motherPhone: v})}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Email</label>
                    <input type="email" value={editForm.motherEmail} onChange={e => setEditForm({...editForm, motherEmail: e.target.value})} className={inputClass} />
                  </div>
                </div>
              </div>
              <div className="h-px bg-brand-card-border"></div>
              {/* Father Details */}
              <div className="space-y-3">
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider">Father</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Name</label>
                    <input type="text" value={editForm.fatherName} onChange={e => setEditForm({...editForm, fatherName: e.target.value})} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Occupation</label>
                    <input type="text" value={editForm.fatherOccupation} onChange={e => setEditForm({...editForm, fatherOccupation: e.target.value})} className={inputClass} />
                  </div>
                  <PhoneField
                    label="Phone"
                    multiple
                    value={editForm.fatherPhone}
                    onChange={v => setEditForm({...editForm, fatherPhone: v})}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Email</label>
                    <input type="email" value={editForm.fatherEmail} onChange={e => setEditForm({...editForm, fatherEmail: e.target.value})} className={inputClass} />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6 flex-1">
              <div>
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider mb-2">Mother</p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="font-medium text-brand-text">{student.motherName || 'N/A'}</p>
                    <p className="text-brand-text-dim text-xs">{student.motherOccupation || 'No Occupation'}</p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="font-medium text-brand-text flex items-center justify-end gap-1"><Phone size={12}/> {student.motherPhone ? formatPhones(student.motherPhone) : 'N/A'}</p>
                    {student.motherEmail && <p className="text-brand-text-dim text-xs font-mono">{student.motherEmail}</p>}
                  </div>
                </div>
                <ParentPortalAccess student={student} role="mother" isAdmin={isAdmin} onChange={(update) => setStudent(prev => ({ ...prev, ...update }))} />
              </div>
              <div className="h-px bg-brand-card-border"></div>
              <div>
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider mb-2">Father</p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="font-medium text-brand-text">{student.fatherName || 'N/A'}</p>
                    <p className="text-brand-text-dim text-xs">{student.fatherOccupation || 'No Occupation'}</p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="font-medium text-brand-text flex items-center justify-end gap-1"><Phone size={12}/> {student.fatherPhone ? formatPhones(student.fatherPhone) : 'N/A'}</p>
                    {student.fatherEmail && <p className="text-brand-text-dim text-xs font-mono">{student.fatherEmail}</p>}
                  </div>
                </div>
                <ParentPortalAccess student={student} role="father" isAdmin={isAdmin} onChange={(update) => setStudent(prev => ({ ...prev, ...update }))} />
              </div>
            </div>
          )}
        </div>

        {/* Medical & Emergency */}
        <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl grid grid-cols-1 md:grid-cols-2 gap-6 lg:col-span-2">
          {/* Medical */}
          <div>
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <HeartPulse size={20} className="text-red-500" /> Medical Profile
            </h3>
            {isEditing ? (
              <div className="space-y-4 text-sm">
                <div>
                  <label className="text-brand-text-dim text-xs block mb-1">Allergies</label>
                  <input type="text" value={editForm.allergiesList} onChange={e => setEditForm({...editForm, allergiesList: e.target.value})} className={inputClass} placeholder="e.g. Peanuts, None" />
                </div>
                <div>
                  <label className="text-brand-text-dim text-xs block mb-1">Medical Conditions</label>
                  <textarea value={editForm.medicalConditions} onChange={e => setEditForm({...editForm, medicalConditions: e.target.value})} className={`${inputClass} h-16 resize-none`} placeholder="Describe any chronic medical conditions..." />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Physician Name</label>
                    <input type="text" value={editForm.physicianName} onChange={e => setEditForm({...editForm, physicianName: e.target.value})} className={inputClass} />
                  </div>
                  <PhoneField
                    label="Physician Phone"
                    value={editForm.physicianPhone}
                    onChange={v => setEditForm({...editForm, physicianPhone: v})}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="flex gap-2">
                  <AlertTriangle size={16} className={student.allergiesList ? 'text-red-500' : 'text-brand-text-dim'} />
                  <div>
                    <p className="text-brand-text-dim text-xs">Allergies</p>
                    <p className={`font-medium ${student.allergiesList ? 'text-red-500 dark:text-red-400' : 'text-brand-text'}`}>{student.allergiesList || 'None Reported'}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <FileText size={16} className="text-brand-text-dim" />
                  <div>
                    <p className="text-brand-text-dim text-xs">Conditions</p>
                    <p className="font-medium text-brand-text">{student.medicalConditions || 'None Reported'}</p>
                  </div>
                </div>
                {student.physicianName && (
                  <div className="bg-black/5 dark:bg-white/5 p-3 rounded-lg border border-brand-card-border mt-2">
                    <p className="text-brand-text-dim text-xs">Primary Physician</p>
                    <p className="font-medium text-brand-text">{student.physicianName}</p>
                    <p className="text-brand-text text-xs flex items-center gap-1 mt-1"><Phone size={10}/> {student.physicianPhone ? formatPhones(student.physicianPhone) : 'No Phone'}</p>
                  </div>
                )}
              </div>
            )}
          </div>
          
          {/* Emergency & Pickup */}
          <div>
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <Phone size={20} className="text-orange-500" /> Emergency & Pickup
            </h3>
            {isEditing ? (
              <div className="space-y-4 text-sm">
                <p className="text-brand-text-dim text-xs font-bold uppercase tracking-wider -mb-2">Emergency Contact</p>
                <div>
                  <label className="text-brand-text-dim text-xs block mb-1">Contact Name</label>
                  <input type="text" value={editForm.emergencyContactName} onChange={e => setEditForm({...editForm, emergencyContactName: e.target.value})} className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Relationship</label>
                    <input type="text" value={editForm.emergencyRelationship} onChange={e => setEditForm({...editForm, emergencyRelationship: e.target.value})} className={inputClass} />
                  </div>
                  <PhoneField
                    label="Phone"
                    multiple
                    value={editForm.emergencyPhone}
                    onChange={v => setEditForm({...editForm, emergencyPhone: v})}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                </div>
                
                <div className="h-px bg-brand-card-border my-2"></div>
                <p className="text-brand-text-dim text-xs font-bold uppercase tracking-wider -mb-2">Authorized Pickup</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Name</label>
                    <input type="text" value={editForm.pickup1Name} onChange={e => setEditForm({...editForm, pickup1Name: e.target.value})} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Relationship</label>
                    <input type="text" value={editForm.pickup1Rel} onChange={e => setEditForm({...editForm, pickup1Rel: e.target.value})} className={inputClass} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-orange-50 dark:bg-orange-950/20 p-4 rounded-xl border border-orange-100 dark:border-orange-900/30">
                  <p className="text-orange-600 dark:text-orange-500 text-xs font-bold uppercase tracking-wider mb-1">Emergency Contact</p>
                  <p className="font-bold text-brand-text text-lg">{student.emergencyContactName || 'N/A'}</p>
                  <p className="text-orange-600 dark:text-orange-400 font-medium text-sm mb-2">{student.emergencyRelationship || 'Relationship Not Set'}</p>
                  <p className="font-black text-xl text-orange-600 dark:text-orange-500 flex items-center gap-2">
                    <Phone size={18} /> {student.emergencyPhone ? formatPhones(student.emergencyPhone) : 'No Phone'}
                  </p>
                </div>
                
                {student.pickup1Name && (
                  <div className="flex items-center justify-between p-3 border border-brand-card-border rounded-lg bg-brand-bg">
                    <div>
                      <p className="text-brand-text-dim text-xs font-bold uppercase tracking-wider mb-0.5">Authorized Pickup</p>
                      <p className="font-medium text-brand-text">{student.pickup1Name}</p>
                    </div>
                    <div className="text-right">
                      <span className="bg-brand-primary/10 text-brand-primary px-2 py-0.5 rounded text-xs font-bold">{student.pickup1Rel}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Other Information (Siblings) */}
        <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl lg:col-span-2">
          <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
            <UserCheck size={20} className="text-brand-text-dim" /> Sibling Information
          </h3>
          {isEditing ? (
            <div className="space-y-4 text-sm">
              <label className="flex items-center gap-2 text-brand-text cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={editForm.hasSiblings}
                  onChange={e => setEditForm({...editForm, hasSiblings: e.target.checked})}
                  className="w-4 h-4 text-brand-primary rounded focus:ring-brand-primary"
                />
                Student has siblings studying here
              </label>
              
              {editForm.hasSiblings && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-black/5 dark:bg-white/5 rounded-lg border border-brand-card-border">
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Sibling Name</label>
                    <input type="text" value={editForm.sibling1Name} onChange={e => setEditForm({...editForm, sibling1Name: e.target.value})} className={inputClass} placeholder="Name" />
                  </div>
                  <div>
                    <label className="text-brand-text-dim text-xs block mb-1">Class / Grade</label>
                    <input type="text" value={editForm.sibling1Detail} onChange={e => setEditForm({...editForm, sibling1Detail: e.target.value})} className={inputClass} placeholder="e.g. LKG" />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              {student.hasSiblings ? (
                <div className="inline-flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-brand-bg border border-brand-card-border rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-brand-primary/10 flex items-center justify-center text-brand-primary"><Users size={18}/></div>
                    <div>
                      <p className="font-bold text-brand-text">{student.sibling1Name || 'Unnamed Sibling'}</p>
                      <p className="text-brand-text-dim text-xs">{student.sibling1Detail || 'Class Unknown'}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-brand-text-dim text-sm">No siblings reported.</p>
              )}
            </div>
          )}
        </div>

        <StudentRemarks studentId={student.id} studentName={student.name} />

      </div>

      {isDiscontinueOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-brand-card border border-brand-card-border rounded-2xl w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between p-5 border-b border-brand-card-border">
              <h3 className="font-bold text-brand-text flex items-center gap-2">
                <CircleSlash2 size={18} className="text-amber-600" /> Discontinue {student.name}
              </h3>
              <button onClick={() => setIsDiscontinueOpen(false)} className="text-brand-text-dim hover:text-brand-text">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <p className="text-brand-text-dim">
                The student stays on record with their full fee and payment history. They move off
                the active rolls and attendance, and monthly fees stop accruing past the exit month.
              </p>

              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Last Attending Date</label>
                <input
                  type="date"
                  value={discontinueForm.effectiveDate}
                  onChange={e => setDiscontinueForm({ ...discontinueForm, effectiveDate: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Reason</label>
                <select
                  value={discontinueForm.reason}
                  onChange={e => setDiscontinueForm({ ...discontinueForm, reason: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Select a reason</option>
                  <option value="Relocation">Relocation</option>
                  <option value="Transferred to another school">Transferred to another school</option>
                  <option value="Financial reasons">Financial reasons</option>
                  <option value="Health reasons">Health reasons</option>
                  <option value="Course/Programme completed">Course/Programme completed</option>
                  <option value="Parent request">Parent request</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="text-brand-text-dim text-xs block mb-1">Notes (optional)</label>
                <textarea
                  rows={3}
                  value={discontinueForm.notes}
                  onChange={e => setDiscontinueForm({ ...discontinueForm, notes: e.target.value })}
                  className={inputClass}
                  placeholder="Anything worth recording for later reference"
                />
              </div>

              <label className="flex items-start gap-2 text-brand-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={discontinueForm.waiveFinalMonth}
                  onChange={e => setDiscontinueForm({ ...discontinueForm, waiveFinalMonth: e.target.checked })}
                  className="w-4 h-4 mt-0.5 text-brand-primary rounded focus:ring-brand-primary"
                />
                <span>
                  Do not charge fees for the exit month
                  <span className="block text-brand-text-dim text-xs">
                    By default the month they left is billed in full.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 p-5 border-t border-brand-card-border">
              <button
                onClick={() => setIsDiscontinueOpen(false)}
                disabled={savingEnrollment}
                className="bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 px-4 py-2 rounded-md font-medium text-sm text-brand-text disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDiscontinue}
                disabled={savingEnrollment}
                className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-md font-bold text-sm flex items-center gap-2 disabled:opacity-50"
              >
                {savingEnrollment ? <Loader size={16} className="animate-spin" /> : <CircleSlash2 size={16} />}
                Confirm Discontinuation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
