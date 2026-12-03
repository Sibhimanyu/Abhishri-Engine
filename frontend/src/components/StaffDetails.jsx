import { Cake, Heart, KeyRound, Lock, Star, User, Briefcase, Wallet } from 'lucide-react';
import { Field, FieldValue, TextInput, Select, Textarea } from '../ui/Field';
import PhoneField from '../ui/PhoneField';
import Button from '../ui/Button';
import { FormSection, FormSections } from '../ui/Layout';
import ChoiceTiles from '../ui/ChoiceTiles';
import { TAMIL_NATCHATRAMS, TAMIL_MONTHS } from '../utils/astrologyApi';
import { ACCESS_ROLES, EMAIL_ONLY_REASON, arattaiAccessOptions, arattaiRoleFor, roleIsEmailOnly } from '../utils/userAccess';
import { formatPhones } from '../../../functions/src/shared/phone.mjs';

// The staff record's fields, drawn once for all three screens: new staff (mode "create"), edit
// and view. One column of settings-style sections, same order, same positions; only the control
// changes (input or text).
// The screens own the data and what saving does; this only draws it.

const LOOK = 'form';
const dateText = (v) => (v ? new Date(v).toLocaleDateString() : '');

const SELECT = 'w-full';

/**
 * The whole staff form. values (create): signInEmail / signInArattai booleans. values (edit/view):
 * arattaiSignIn; `emailKeyed` says whether the record is keyed by its email (set when added).
 * values.accessRole is the "App access" choice; in edit/view `accessState` is 'doc' (the person has an
 * allowed_users record), 'none' (keyed by email but no record) or unknown/undefined (not read: non-admins).
 * Admins pick the role; everyone else sees nothing here.
 */
export default function StaffForm({ mode, values, onChange, isAdmin = false, hasLeft = false, emailOnly: emailOnlyProp = false, emailKeyed = false, accessState, canSeeFinancials = false, onSuggest, suggesting = false }) {
  let emailOnly = emailOnlyProp;
  const create = mode === 'create';
  const view = mode === 'view';
  const phoneText = (values.phone || '').trim();

  if (create) emailOnly = !!values.signInEmail && roleIsEmailOnly(values.accessRole);
  const emailOn = create ? !!values.signInEmail : emailKeyed;
  const arattaiOn = create ? !!values.signInArattai : !hasLeft && !emailOnly && values.arattaiSignIn === true && !!phoneText;
  const methods = [emailOn && 'email', arattaiOn && 'arattai'].filter(Boolean);

  let arattaiReason;
  if (emailOnly && create) arattaiReason = EMAIL_ONLY_REASON;
  if (!create) {
    if (emailOnly) arattaiReason = EMAIL_ONLY_REASON;
    else if (hasLeft) arattaiReason = 'Marked as left. Mark them as returned first.';
    else if (!isAdmin) arattaiReason = 'Only an admin can change this.';
    else if (!phoneText) arattaiReason = 'Add a mobile number first. The code is sent to it.';
  }
  const options = [
    { value: 'email', title: 'Email', description: 'Google or email and password', disabled: !create, reason: 'Set when they were added' },
    { value: 'arattai', title: 'Code on Arattai', description: 'A code is sent to their own mobile', disabled: !!arattaiReason, reason: arattaiReason },
  ];
  const onMethods = (next) => {
    if (create) {
      onChange('signInEmail', next.includes('email'));
      onChange('signInArattai', next.includes('arattai') && !emailOnly);
    } else {
      onChange('arattaiSignIn', next.includes('arattai'));
    }
  };

  // App access: the role of their email account. Someone who signs in only with an Arattai
  // code has Teacher or Staff (staff.appRole); Front office and Admin are email-only.
  const arattaiTiles = arattaiAccessOptions();
  const arattaiPick = (role) => arattaiRoleFor({ appRole: role });
  let access = null;
  if (create) {
    if (values.signInEmail) access = { value: values.accessRole || 'teacher', readOnly: false };
    else if (values.signInArattai) access = { value: arattaiPick(values.accessRole), readOnly: false, options: arattaiTiles };
  } else if (isAdmin) {
    if (emailKeyed) {
      if (accessState === 'none') access = { value: null, readOnly: true, note: 'No app access', hint: 'Give access in User Access.' };
      else if (accessState === 'own') access = { value: values.accessRole, readOnly: true, hint: view ? undefined : "You can't change your own access. Another admin can." };
      else if (accessState === 'doc') access = { value: values.accessRole, readOnly: view || hasLeft, hint: hasLeft && !view ? 'Marked as left. Mark them as returned first.' : undefined };
    } else if (arattaiOn || values.arattaiSignIn === true) access = { value: arattaiPick(values.accessRole), readOnly: view || hasLeft, options: arattaiTiles, hint: hasLeft && !view ? 'Marked as left. Mark them as returned first.' : undefined };
  }
  const onAccess = (role) => {
    onChange('accessRole', role);
    if (create && roleIsEmailOnly(role) && values.signInEmail) onChange('signInArattai', false);
  };

  const programs = [values.worksInPreschool && 'preschool', values.worksInTuition && 'tuition'].filter(Boolean);
  const onPrograms = (next) => {
    onChange('worksInPreschool', next.includes('preschool'));
    onChange('worksInTuition', next.includes('tuition'));
  };

  return (
    <FormSections>
      <FormSection title="Basics" icon={User} description="Who they are and what they do.">
        <div className="flex flex-col sm:flex-row gap-5 items-start">
          <div aria-hidden="true" className="w-20 h-20 rounded-2xl text-white flex items-center justify-center font-bold text-3xl shrink-0 bg-gradient-to-tr from-brand-secondary/80 to-brand-primary/80 uppercase border border-brand-card-border">
            {(values.name || 'S').charAt(0)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 w-full min-w-0">
            {view ? (
              <FieldValue label="Full name">
                {values.name}
                {hasLeft && <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">Left</span>}
              </FieldValue>
            ) : (
              <Field label="Full name" look={LOOK} required={create}>
                <TextInput value={values.name} onChange={(v) => onChange('name', v)} className="w-full" placeholder="Enter full name" required={create} />
              </Field>
            )}
            {view ? (
              <FieldValue label="Designation">{values.designation || 'Staff Member'}</FieldValue>
            ) : (
              <Field label="Designation" look={LOOK}>
                <TextInput value={values.designation} onChange={(v) => onChange('designation', v)} className="w-full" placeholder="e.g. Lead Teacher" />
              </Field>
            )}
          </div>
        </div>
      </FormSection>

      <FormSection title="Sign-in" icon={KeyRound} description="How they get into the app.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {view ? (
            <FieldValue label="Mobile number">{phoneText ? formatPhones(values.phone) : ''}</FieldValue>
          ) : (
            <PhoneField
              look={LOOK}
              label="Mobile number"
              required={create && arattaiOn}
              value={values.phone}
              onChange={(v) => onChange('phone', v)}
            />
          )}
          {create ? (
            <Field label={emailOn ? 'Login email' : 'Email (optional)'} look={LOOK} required={emailOn} hint={emailOn ? 'They sign in with this email.' : undefined}>
              <TextInput type="email" value={values.email} onChange={(v) => onChange('email', v)} className="w-full" placeholder="e.g. staff@school.com" required={emailOn} />
            </Field>
          ) : view ? (
            <FieldValue label="Email">{values.email}</FieldValue>
          ) : (
            <Field label="Email" look={LOOK}>
              <div className="relative">
                <TextInput type="email" value={values.email} disabled readOnly className="w-full pr-9" />
                <Lock size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-text-dim" aria-hidden="true" />
              </div>
            </Field>
          )}
          <div className="sm:col-span-2">
            <p className="mb-1 text-xs font-medium text-brand-text-dim" id="signin-label">Sign-in methods</p>
            <ChoiceTiles multiple label="Sign-in methods" options={options} value={methods} onChange={onMethods} readOnly={view} />
            {methods.length === 0 && <p className="mt-2 text-xs text-brand-text-dim">No app login — they won't use the app.</p>}
            {!create && !view && arattaiReason && !hasLeft && isAdmin && <p className="mt-2 text-xs text-brand-text-dim">{arattaiReason}</p>}
            {!create && !view && hasLeft && <p className="mt-2 text-xs text-brand-text-dim">{arattaiReason}</p>}
            {!create && !view && <p className="mt-1 text-xs text-brand-text-dim">{emailKeyed ? "Email sign-in was set when they were added and can't change here." : 'Email sign-in can only be chosen when adding someone.'}</p>}
          </div>
          {access && (
            <div className="sm:col-span-2">
              <p className="mb-1 text-xs font-medium text-brand-text-dim">App access</p>
              <ChoiceTiles label="App access" options={access.options || ACCESS_ROLES} value={access.value} onChange={onAccess} readOnly={access.readOnly} />
              {access.note && <p className="mt-2 text-xs font-medium text-brand-text">{access.note}</p>}
              {access.hint && <p className="mt-2 text-xs text-brand-text-dim">{access.hint}</p>}
            </div>
          )}
        </div>
      </FormSection>

      <FormSection title="Work" icon={Briefcase} description="Joining date, programs and unit.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {view ? (
            <FieldValue label="Joining Date">{dateText(values.joiningDate)}</FieldValue>
          ) : (
            <Field label="Joining Date" look={LOOK}>
              <TextInput type="date" value={values.joiningDate} onChange={(v) => onChange('joiningDate', v)} className="w-full" />
            </Field>
          )}
          {!create && (view ? (
            <FieldValue label="Wing / Unit" className="capitalize" empty="None">{values.wing}</FieldValue>
          ) : (
            <Field label="Wing / Unit" look={LOOK}>
              <Select value={values.wing ?? ''} onChange={(v) => onChange('wing', v)} className={SELECT}>
                <option value="">None</option>
                <option value="junior">Junior Wing</option>
                <option value="senior">Senior Wing</option>
                <option value="admin">Administration</option>
                <option value="operations">Operations</option>
              </Select>
            </Field>
          ))}
          <div className="sm:col-span-2">
            <p className="mb-1 text-xs font-medium text-brand-text-dim">Program Assignment</p>
            <ChoiceTiles
              multiple
              label="Program Assignment"
              options={[{ value: 'preschool', title: 'Preschool' }, { value: 'tuition', title: 'Tuition' }]}
              value={programs}
              onChange={onPrograms}
              readOnly={view}
            />
          </div>
        </div>
      </FormSection>

      <FormSection title="Personal" icon={Heart} description="Health and who to call in an emergency.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {view ? (
            <>
              <FieldValue label="Blood Group">{values.bloodGroup}</FieldValue>
              <FieldValue label="Emergency Contact Details" empty="None listed">{values.emergencyContact}</FieldValue>
              <FieldValue label="Home Address" className="sm:col-span-2">{values.address}</FieldValue>
            </>
          ) : (
            <>
              <Field label="Blood Group" look={LOOK}>
                <TextInput value={values.bloodGroup} onChange={(v) => onChange('bloodGroup', v)} className="w-full" placeholder="e.g. O+, A-" />
              </Field>
              <Field label="Emergency Contact Details" look={LOOK}>
                <TextInput value={values.emergencyContact} onChange={(v) => onChange('emergencyContact', v)} className="w-full" placeholder="e.g. Jane Doe (Spouse) - 9876543210" />
              </Field>
              <Field label="Home Address" look={LOOK} className="sm:col-span-2">
                <Textarea rows={2} value={values.address} onChange={(v) => onChange('address', v)} className="w-full resize-none" placeholder="Street Address, City, State" />
              </Field>
            </>
          )}
        </div>
      </FormSection>

      <FormSection title="Birth & astrology" icon={Cake} description="Used for the Tamil birth star details.">
        {view ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FieldValue label="Date of Birth">{dateText(values.dob)}</FieldValue>
            <FieldValue label="Time of Birth">{values.birthTime}</FieldValue>
            <FieldValue label="Birth City">{values.birthCity}</FieldValue>
            <FieldValue label="Tamil Natchatram">{values.nakshatra}</FieldValue>
            <FieldValue label="Tamil Month">{values.tamilMonth}</FieldValue>
            <FieldValue label="Tamil Day">{values.tamilDay}</FieldValue>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <Field label="Date of Birth" look={LOOK}>
                <TextInput type="date" value={values.dob} onChange={(v) => onChange('dob', v)} className="w-full" />
              </Field>
              <Field label="Time of Birth" look={LOOK}>
                <TextInput type="time" value={values.birthTime} onChange={(v) => onChange('birthTime', v)} className="w-full" />
              </Field>
              <Field label="Birth City" look={LOOK}>
                <TextInput value={values.birthCity} onChange={(v) => onChange('birthCity', v)} className="w-full" placeholder="e.g. Chennai" />
              </Field>
            </div>
            <div className="bg-black/[0.03] dark:bg-white/[0.04] border border-brand-card-border rounded-lg p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-xs font-medium text-brand-text-dim">Calculated details</p>
                <Button variant="secondary" size="sm" icon={Star} onClick={onSuggest} loading={suggesting}>Suggest Details</Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="Tamil Natchatram" look={LOOK}>
                  <Select value={values.nakshatra} onChange={(v) => onChange('nakshatra', v)} className={SELECT}>
                    <option value="">Select Nakshatra</option>
                    {TAMIL_NATCHATRAMS.map(n => <option key={n} value={n}>{n}</option>)}
                  </Select>
                </Field>
                <Field label="Tamil Month" look={LOOK}>
                  <Select value={values.tamilMonth} onChange={(v) => onChange('tamilMonth', v)} className={SELECT}>
                    <option value="">Select Month</option>
                    {TAMIL_MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
                  </Select>
                </Field>
                <Field label="Tamil Day" look={LOOK}>
                  <Select value={values.tamilDay} onChange={(v) => onChange('tamilDay', v)} className={SELECT}>
                    <option value="">Select Day</option>
                    {Array.from({ length: 32 }, (_, i) => i + 1).map(d => <option key={d} value={d.toString()}>{d}</option>)}
                  </Select>
                </Field>
              </div>
            </div>
          </>
        )}
      </FormSection>

      {(create || canSeeFinancials) && (
        <FormSection title="Wallet" icon={Wallet} description="Expenses, payouts and advances.">
          <div className="p-4 rounded-lg border flex items-center gap-4 bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <Wallet size={24} className="shrink-0" aria-hidden="true" />
            <div>
              <h4 className="font-bold text-sm">{create ? 'Staff Wallet' : 'Staff Wallet Active'}</h4>
              <p className="text-xs opacity-80 mt-0.5">
                {create
                  ? 'A wallet is automatically provisioned for all staff to log expenses and receive payouts.'
                  : 'This staff member has an active wallet for expenses, payouts, and advances.'}
              </p>
            </div>
          </div>
        </FormSection>
      )}
    </FormSections>
  );
}
