import { localKey } from '../utils/reportUtils';
import React, { useState } from 'react';
import { doc, setDoc, serverTimestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { ArrowLeft, UserPlus, Save, X, User, Briefcase, Phone, DollarSign, HeartPulse, Star } from 'lucide-react';
import { calculateNakshatra, TAMIL_NATCHATRAMS, TAMIL_MONTHS } from '../utils/astrologyApi';
import { notify } from '../ui/dialogs';
import PhoneField from '../ui/PhoneField';
import { planStaffOnboarding, SIGN_IN } from '../utils/staffOnboarding';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { controlClass } from '../ui/styles';
import { normalizePhone } from '../../../functions/src/shared/phone.mjs';

export default function StaffOnboardingForm({ onBack, onSuccess }) {
  const { currentUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    signIn: SIGN_IN.ARATTAI,
    email: '',
    name: '',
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

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    let plan;
    try {
      setSaving(true);
      // Mobiles that already sign in with an Arattai code: each teacher needs their own.
      const signInPhones = {};
      if (formData.signIn === SIGN_IN.ARATTAI) {
        const snap = await getDocs(query(collection(firestore, 'staff'), where('arattaiSignIn', '==', true)));
        snap.docs.forEach(d => {
          const s = d.data();
          const p = s.status !== 'left' && normalizePhone(s.phone);
          if (p) signInPhones[p] = s.name || 'Another staff member';
        });
      }
      plan = planStaffOnboarding(formData, { newId: doc(collection(firestore, 'staff')).id, signInPhones });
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

      // 2. Email sign-in only: the access record (Arattai-code accounts are made by the server
      // on first sign-in; staff without app login get none).
      if (plan.access) {
        await setDoc(doc(firestore, 'allowed_users', plan.access.id), { ...plan.access.data, updatedAt: serverTimestamp() }, { merge: true });
      }

      logAudit({
        action: 'STAFF_ONBOARDED',
        module: 'staff_directory',
        targetId: staffId,
        targetName: formData.name,
        performedBy: currentUser?.email,
        details: { signIn: formData.signIn, designation: formData.designation, worksInPreschool: formData.worksInPreschool, worksInTuition: formData.worksInTuition }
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

  const inputClass = `w-full ${controlClass}`;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 max-w-4xl mx-auto">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <Button icon={ArrowLeft} onClick={onBack} disabled={saving} className="whitespace-nowrap">
          Cancel Onboarding
        </Button>
        <h2 className="text-xl font-extrabold text-brand-text flex items-center gap-2">
          <UserPlus className="text-brand-primary" size={24} />
          New Staff Onboarding
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Profile Card Header */}
        <div className="bg-brand-card border border-brand-card-border rounded-2xl p-6 md:p-8 shadow-sm flex flex-col md:flex-row gap-6 items-start">
          <div className="w-20 h-20 rounded-2xl text-white flex items-center justify-center font-bold text-3xl shadow-inner shrink-0 bg-gradient-to-tr from-brand-secondary/80 to-brand-primary/80 uppercase border border-brand-card-border">
            {(formData.name || 'S').charAt(0)}
          </div>
          <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Full Name *" labelClassName="text-xs font-bold text-brand-text-dim uppercase block mb-1">
              <input 
                type="text" 
                name="name" 
                value={formData.name} 
                onChange={handleChange} 
                className={`${inputClass} text-base font-bold`}
                placeholder="Enter Name"
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <p className="text-xs font-bold text-brand-text-dim uppercase mb-1.5" id="signin-label">How will they sign in?</p>
              <div role="radiogroup" aria-labelledby="signin-label" className="flex flex-wrap gap-2">
                {[
                  [SIGN_IN.ARATTAI, 'Code on Arattai', 'Teachers: a code is sent to their own mobile'],
                  [SIGN_IN.EMAIL, 'Email', 'Google or email and password'],
                  [SIGN_IN.NONE, 'No app login', "They don't use the app"],
                ].map(([id, label, hint]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={formData.signIn === id}
                    onClick={() => setFormData(prev => ({ ...prev, signIn: id }))}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors ${formData.signIn === id ? 'border-brand-primary bg-brand-primary/10' : 'border-brand-card-border hover:border-brand-primary/50'}`}
                  >
                    <span className={`block text-sm font-bold ${formData.signIn === id ? 'text-brand-primary' : 'text-brand-text'}`}>{label}</span>
                    <span className="block text-[11px] text-brand-text-dim">{hint}</span>
                  </button>
                ))}
              </div>
            </div>
            <PhoneField
              label={formData.signIn === SIGN_IN.ARATTAI ? 'Mobile number' : 'Mobile number (optional)'}
              required={formData.signIn === SIGN_IN.ARATTAI}
              value={formData.phone}
              onChange={v => setFormData(prev => ({ ...prev, phone: v }))}
              labelClassName="text-xs font-bold text-brand-text-dim uppercase block mb-1"
              inputClassName={inputClass}
            />
            <Field
              label={formData.signIn === SIGN_IN.EMAIL ? 'Login email *' : 'Email (optional)'}
              labelClassName="text-xs font-bold text-brand-text-dim uppercase block mb-1"
              hint={formData.signIn === SIGN_IN.EMAIL ? 'They sign in with this email.' : null}
            >
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className={inputClass}
                placeholder="e.g. staff@school.com"
                required={formData.signIn === SIGN_IN.EMAIL}
              />
            </Field>
          </div>
        </div>

        {/* Form Sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Employment Details */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <Briefcase size={20} className="text-brand-text-dim" /> Employment Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Designation" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="designation"
                  value={formData.designation} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="e.g. Lead Teacher"
                />
              </Field>
              <Field label="Joining Date" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="date" 
                  name="joiningDate"
                  value={formData.joiningDate} 
                  onChange={handleChange} 
                  className={inputClass} 
                />
              </Field>
              <fieldset className="col-span-1 sm:col-span-2">
                <legend className="text-brand-text-dim text-xs block mb-2">Program Assignment</legend>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer bg-black/5 dark:bg-white/5 border border-brand-card-border px-3 py-2 rounded-lg hover:border-brand-primary transition-colors">
                    <input 
                      type="checkbox" 
                      name="worksInPreschool"
                      checked={formData.worksInPreschool} 
                      onChange={handleChange}
                      className="w-4 h-4 rounded text-brand-primary focus:ring-brand-primary cursor-pointer"
                    />
                    <span className="text-sm font-bold text-brand-text">Preschool</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer bg-black/5 dark:bg-white/5 border border-brand-card-border px-3 py-2 rounded-lg hover:border-brand-secondary transition-colors">
                    <input 
                      type="checkbox" 
                      name="worksInTuition"
                      checked={formData.worksInTuition} 
                      onChange={handleChange}
                      className="w-4 h-4 rounded text-brand-secondary focus:ring-brand-secondary cursor-pointer"
                    />
                    <span className="text-sm font-bold text-brand-text">Tuition</span>
                  </label>
                </div>
              </fieldset>
            </div>
          </div>

          {/* Personal Details */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <User size={20} className="text-brand-text-dim" /> Contact & Personal
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Blood Group" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="bloodGroup"
                  value={formData.bloodGroup} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="e.g. O+, A-"
                />
              </Field>
              <Field label="Home Address" labelClassName="text-brand-text-dim text-xs block mb-1" className="sm:col-span-2 mt-2">
                <textarea 
                  name="address"
                  rows={2}
                  value={formData.address} 
                  onChange={handleChange} 
                  className={`${inputClass} resize-none`}
                  placeholder="Street Address, City, State"
                />
              </Field>

              {/* Astrological Details Block for Staff */}
              <div className="sm:col-span-2 mt-4 border-t border-brand-card-border pt-4">
                <h4 className="text-sm font-semibold text-brand-text flex items-center gap-2 mb-3">
                  <Star size={16} className="text-yellow-500"/>
                  Astrological Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                  <Field label="Date of Birth" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input type="date" name="dob" value={formData.dob} onChange={handleChange} className={inputClass} />
                  </Field>
                  <Field label="Time of Birth" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input type="time" name="birthTime" value={formData.birthTime} onChange={handleChange} className={inputClass} />
                  </Field>
                  <Field label="Birth City" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input type="text" name="birthCity" value={formData.birthCity} onChange={handleChange} className={inputClass} placeholder="e.g. Chennai"/>
                  </Field>
                </div>

                <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-xs font-medium text-brand-text-dim">Calculated details:</p>
                    <Button
                      variant="primary" size="sm" icon={Star}
                      onClick={handleSuggestNakshatra}
                      loading={suggestingNakshatra}
                      className="bg-yellow-500! hover:bg-yellow-600!"
                    >
                      Suggest Details
                    </Button>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Field label="Tamil Natchatram" labelClassName="text-brand-text-dim text-xs block mb-1">
                      <select name="nakshatra" value={formData.nakshatra} onChange={handleChange} className={inputClass}>
                        <option value="">Select Nakshatra</option>
                        {TAMIL_NATCHATRAMS.map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </Field>
                    <Field label="Tamil Month" labelClassName="text-brand-text-dim text-xs block mb-1">
                      <select name="tamilMonth" value={formData.tamilMonth} onChange={handleChange} className={inputClass}>
                        <option value="">Select Month</option>
                        {TAMIL_MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </Field>
                    <Field label="Tamil Day" labelClassName="text-brand-text-dim text-xs block mb-1">
                      <select name="tamilDay" value={formData.tamilDay} onChange={handleChange} className={inputClass}>
                        <option value="">Select Day</option>
                        {Array.from({ length: 32 }, (_, i) => i + 1).map(d => <option key={d} value={d.toString()}>{d}</option>)}
                      </select>
                    </Field>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <Phone size={20} className="text-orange-500" /> Emergency Information
            </h3>
            <div className="space-y-4 text-sm">
              <Field label="Emergency Contact Details" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="emergencyContact"
                  value={formData.emergencyContact} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="e.g. Jane Doe (Spouse) - 9876543210"
                />
              </Field>
            </div>
          </div>

          {/* Financial & Wallet */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <DollarSign size={20} className="text-emerald-500" /> Financial Settings
            </h3>
            <div className="bg-brand-secondary/5 border border-brand-secondary/20 p-4 rounded-xl mt-2">
              <div className="flex items-center gap-3">
                <div className="w-5 h-5 rounded-full bg-brand-secondary flex items-center justify-center text-white shrink-0">
                  <DollarSign size={12} />
                </div>
                <div>
                  <span className="font-bold text-brand-text text-sm">Staff Wallet</span>
                  <p className="text-xs text-brand-text-dim mt-0.5">A wallet is automatically provisioned for all staff to log expenses and receive payouts.</p>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-3 pt-4 border-t border-brand-card-border">
          <Button icon={X} onClick={onBack} disabled={saving} className="px-6 py-2.5">
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={Save} loading={saving} className="px-8 py-2.5">
            {saving ? 'Processing...' : 'Complete Onboarding'}
          </Button>
        </div>

      </form>
    </div>
  );
}
