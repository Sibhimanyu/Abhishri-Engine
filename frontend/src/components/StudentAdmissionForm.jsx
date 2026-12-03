import { localKey } from '../utils/reportUtils';
import React, { useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { ArrowLeft, UserPlus, Save, X, User, Users, HeartPulse, Phone, Loader, Star } from 'lucide-react';
import { calculateNakshatra, TAMIL_NATCHATRAMS, TAMIL_MONTHS } from '../utils/astrologyApi';
import { notify } from '../ui/dialogs';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { controlClass } from '../ui/styles';
import PhoneField from '../ui/PhoneField';
import { storePhoneFields } from '../utils/phoneFields';

export default function StudentAdmissionForm({ studentType, onBack }) {
  const { currentUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [suggestingNakshatra, setSuggestingNakshatra] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    studentType: studentType, // 'preschool' | 'tuition'
    admissionForClass: '',
    dob: '',
    birthTime: '',
    birthCity: '',
    nakshatra: '',
    tamilMonth: '',
    tamilDay: '',
    gender: '',
    aadhaarNo: '',
    enrollmentDate: localKey(new Date()),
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
    emergencyContactName: '',
    emergencyRelationship: '',
    emergencyPhone: ''
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      notify('Student Name is required.', 'error');
      return;
    }
    if (!formData.admissionForClass) {
      notify('Please select admission class/grade.', 'error');
      return;
    }
    const phones = storePhoneFields({
      motherPhone: { label: "Mother's phone", value: formData.motherPhone, multiple: true },
      fatherPhone: { label: "Father's phone", value: formData.fatherPhone, multiple: true },
      emergencyPhone: { label: 'Emergency phone', value: formData.emergencyPhone, multiple: true },
    }, {});
    if (phones.error) {
      notify(phones.error, 'error');
      return;
    }

    try {
      setSaving(true);
      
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

      const directoryPath = formData.studentType === 'preschool' ? 'preschool_directory' : 'tuition_directory';
      const studentsRef = collection(firestore, 'students');
      
      const newStudentRef = await addDoc(studentsRef, {
        ...formData,
        ...phones.updates,
        nakshatra: nakshatraToSave,
        tamilMonth: tamilMonthToSave,
        tamilDay: tamilDayToSave,
        createdAt: serverTimestamp()
      });

      logAudit({
        action: 'STUDENT_CREATED',
        module: 'student_directory',
        targetId: newStudentRef.id,
        targetName: formData.name,
        performedBy: currentUser?.email,
        details: { studentType: formData.studentType, admissionForClass: formData.admissionForClass }
      });

      notify('Student admission registered successfully!', 'success');
      onBack(); // Go back to student directory
    } catch (err) {
      console.error('Error during student admission:', err);
      notify('Failed to register student admission. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestNakshatra = async (isAuto = false) => {
    // If it's a click event, ignore it as the boolean flag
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

  const inputClass = `w-full ${controlClass} py-1.5!`;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 max-w-4xl mx-auto">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <Button icon={ArrowLeft} onClick={onBack} disabled={saving}>
          Cancel Admission
        </Button>
        <h2 className="text-xl font-extrabold text-brand-text flex items-center gap-2">
          <UserPlus className={studentType === 'preschool' ? 'text-brand-primary' : 'text-brand-secondary'} size={24} />
          {studentType === 'preschool' ? 'New Preschool Admission' : 'New Tuition Admission'}
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Profile Card Header */}
        <div className="bg-brand-card border border-brand-card-border rounded-2xl p-6 md:p-8 shadow-sm flex flex-col md:flex-row gap-6 items-start">
          <div className={`w-20 h-20 rounded-2xl text-white flex items-center justify-center font-bold text-3xl shadow-inner shrink-0 ${
            studentType === 'preschool' 
              ? 'bg-gradient-to-tr from-brand-primary/80 to-brand-primary' 
              : 'bg-gradient-to-tr from-brand-secondary/80 to-brand-secondary'
          }`}>
            {(formData.name || 'S').charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Student Full Name" labelClassName="text-xs font-bold text-brand-text-dim uppercase block mb-1" required>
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
            <Field label="Class / Grade" required labelClassName="text-xs font-bold text-brand-text-dim uppercase block mb-1">
              {studentType === 'preschool' ? (
                <select
                  name="admissionForClass"
                  value={formData.admissionForClass}
                  onChange={handleChange}
                  className={inputClass}
                  required
                >
                  <option value="">Select Class</option>
                  <option value="Playgroup">Playgroup</option>
                  <option value="Nursery">Nursery</option>
                  <option value="LKG">LKG</option>
                  <option value="UKG">UKG</option>
                </select>
              ) : (
                <select
                  name="admissionForClass"
                  value={formData.admissionForClass}
                  onChange={handleChange}
                  className={inputClass}
                  required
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
            </Field>
          </div>
        </div>

        {/* Form Sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Personal Details */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <User size={20} className="text-brand-text-dim" /> Personal Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Date of Birth" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="date" 
                  name="dob"
                  value={formData.dob} 
                  onChange={handleChange} 
                  className={inputClass} 
                />
              </Field>
              <Field label="Time of Birth" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="time" 
                  name="birthTime"
                  value={formData.birthTime} 
                  onChange={handleChange} 
                  className={inputClass} 
                />
              </Field>
              <Field label="Birth City" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input type="text" name="birthCity" value={formData.birthCity} onChange={handleChange} className={inputClass} placeholder="e.g. Chennai"/>
              </Field>
              <Field label="Gender" labelClassName="text-brand-text-dim text-xs block mb-1" className="col-span-1">
                <select 
                  name="gender"
                  value={formData.gender} 
                  onChange={handleChange} 
                  className={inputClass} 
                >
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </Field>

              {/* Astrological Details Block */}
              <div className="col-span-1 sm:col-span-2 bg-yellow-500/5 border border-yellow-500/20 rounded-xl p-4 mt-2">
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
                  <Field label="Tamil Natchatram" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <select 
                      name="nakshatra"
                      value={formData.nakshatra} 
                      onChange={handleChange} 
                      className={inputClass} 
                    >
                      <option value="">Select Nakshatra</option>
                      {TAMIL_NATCHATRAMS.map(n => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tamil Month" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <select 
                      name="tamilMonth"
                      value={formData.tamilMonth} 
                      onChange={handleChange} 
                      className={inputClass} 
                    >
                      <option value="">Select Month</option>
                      {TAMIL_MONTHS.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tamil Day" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <select 
                      name="tamilDay"
                      value={formData.tamilDay} 
                      onChange={handleChange} 
                      className={inputClass} 
                    >
                      <option value="">Select Day</option>
                      {Array.from({ length: 32 }, (_, i) => i + 1).map(d => (
                        <option key={d} value={d.toString()}>{d}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <p className="text-[10px] text-yellow-600/70 mt-3 flex items-center gap-1">
                  Click 'Suggest Details' to auto-calculate based on Date, Time, and City of birth. You can manually override any dropdown if needed.
                </p>
              </div>
              {/* End Astrological Details Block */}
              <Field label="Aadhaar No" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="aadhaarNo"
                  value={formData.aadhaarNo} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="12-digit number"
                />
              </Field>
              <Field label="Enrollment Date" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="date" 
                  name="enrollmentDate"
                  value={formData.enrollmentDate} 
                  onChange={handleChange} 
                  className={inputClass} 
                />
              </Field>
              <Field label="Street Address" labelClassName="text-brand-text-dim text-xs block mb-1" className="sm:col-span-2 mt-2">
                <input 
                  type="text" 
                  name="address"
                  value={formData.address} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="Address"
                />
              </Field>
              <Field label="City" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="city"
                  value={formData.city} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="City"
                />
              </Field>
              <Field label="State" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="state"
                  value={formData.state} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="State"
                />
              </Field>
              <Field label="Pin Code" labelClassName="text-brand-text-dim text-xs block mb-1">
                <input 
                  type="text" 
                  name="pinCode"
                  value={formData.pinCode} 
                  onChange={handleChange} 
                  className={inputClass} 
                  placeholder="Pin Code"
                />
              </Field>
            </div>
          </div>

          {/* Parents Information */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl shadow-sm">
            <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
              <Users size={20} className="text-brand-text-dim" /> Family Information
            </h3>
            <div className="space-y-6 text-sm">
              {/* Mother Details */}
              <div className="space-y-3">
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider">Mother</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Mother's Name" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="text" 
                      name="motherName"
                      value={formData.motherName} 
                      onChange={handleChange} 
                      className={inputClass} 
                    />
                  </Field>
                  <Field label="Occupation" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="text" 
                      name="motherOccupation"
                      value={formData.motherOccupation} 
                      onChange={handleChange} 
                      className={inputClass} 
                    />
                  </Field>
                  <PhoneField
                    label="Phone"
                    multiple
                    value={formData.motherPhone}
                    onChange={v => setFormData(prev => ({ ...prev, motherPhone: v }))}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                  <Field label="Email" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="email" 
                      name="motherEmail"
                      value={formData.motherEmail} 
                      onChange={handleChange} 
                      className={inputClass} 
                      placeholder="mother@example.com"
                    />
                  </Field>
                </div>
              </div>
              <div className="h-px bg-brand-card-border"></div>
              {/* Father Details */}
              <div className="space-y-3">
                <p className="text-brand-secondary text-xs font-bold uppercase tracking-wider">Father</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Father's Name" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="text" 
                      name="fatherName"
                      value={formData.fatherName} 
                      onChange={handleChange} 
                      className={inputClass} 
                    />
                  </Field>
                  <Field label="Occupation" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="text" 
                      name="fatherOccupation"
                      value={formData.fatherOccupation} 
                      onChange={handleChange} 
                      className={inputClass} 
                    />
                  </Field>
                  <PhoneField
                    label="Phone"
                    multiple
                    value={formData.fatherPhone}
                    onChange={v => setFormData(prev => ({ ...prev, fatherPhone: v }))}
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                  <Field label="Email" labelClassName="text-brand-text-dim text-xs block mb-1">
                    <input 
                      type="email" 
                      name="fatherEmail"
                      value={formData.fatherEmail} 
                      onChange={handleChange} 
                      className={inputClass} 
                      placeholder="father@example.com"
                    />
                  </Field>
                </div>
              </div>
            </div>
          </div>

          {/* Medical & Emergency Contact */}
          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6 shadow-sm">
            {/* Medical */}
            <div>
              <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
                <HeartPulse size={20} className="text-red-500" /> Medical Information
              </h3>
              <div className="space-y-4">
                <Field label="Allergies" labelClassName="text-brand-text-dim text-xs block mb-1">
                  <input 
                    type="text" 
                    name="allergiesList"
                    value={formData.allergiesList} 
                    onChange={handleChange} 
                    className={inputClass} 
                    placeholder="e.g. Peanuts, Penicillin (leave blank if none)"
                  />
                </Field>
                <Field label="Medical Conditions" labelClassName="text-brand-text-dim text-xs block mb-1">
                  <textarea 
                    name="medicalConditions"
                    value={formData.medicalConditions} 
                    onChange={handleChange} 
                    className={`${inputClass} h-20 resize-none`}
                    placeholder="Describe any chronic medical conditions or notes..."
                  />
                </Field>
              </div>
            </div>
            
            {/* Emergency */}
            <div>
              <h3 className="text-lg font-bold text-brand-text flex items-center gap-2 mb-6 border-b border-brand-card-border pb-3">
                <Phone size={20} className="text-orange-500" /> Emergency Contact *
              </h3>
              <div className="space-y-4">
                <Field label="Contact Name" labelClassName="text-brand-text-dim text-xs block mb-1" required>
                  <input 
                    type="text" 
                    name="emergencyContactName"
                    value={formData.emergencyContactName} 
                    onChange={handleChange} 
                    className={inputClass} 
                    required
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Relationship" labelClassName="text-brand-text-dim text-xs block mb-1" required>
                    <input 
                      type="text" 
                      name="emergencyRelationship"
                      value={formData.emergencyRelationship} 
                      onChange={handleChange} 
                      className={inputClass} 
                      placeholder="e.g. Uncle, Mother"
                      required
                    />
                  </Field>
                  <PhoneField
                    label="Emergency Phone"
                    multiple
                    value={formData.emergencyPhone}
                    onChange={v => setFormData(prev => ({ ...prev, emergencyPhone: v }))}
                    required
                    labelClassName="text-brand-text-dim text-xs block mb-1"
                    inputClassName={inputClass}
                  />
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-3 pt-4 border-t border-brand-card-border">
          <Button icon={X} onClick={onBack} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon={Save}
            loading={saving}
            className={studentType === 'preschool' ? '' : 'bg-brand-secondary! hover:brightness-95'}
          >
            {saving ? 'Processing...' : 'Complete Admission'}
          </Button>
        </div>

      </form>
    </div>
  );
}
