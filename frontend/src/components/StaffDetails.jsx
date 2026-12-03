import { Briefcase, DollarSign, Phone, Star, User, Wallet } from 'lucide-react';
import { Field, FieldValue, TextInput, Select, Textarea } from '../ui/Field';
import PhoneField from '../ui/PhoneField';
import Button from '../ui/Button';
import { SectionCard } from '../ui/Layout';
import { TAMIL_NATCHATRAMS, TAMIL_MONTHS } from '../utils/astrologyApi';
import { SIGN_IN } from '../utils/staffOnboarding';
import { formatPhones } from '../../../functions/src/shared/phone.mjs';

// The staff record's fields, drawn once for all three screens: new staff (mode "create"), edit
// and view. Same cards, same order, same positions; only the control changes (input or text).
// The screens own the data and what saving does; this only draws it.

const LOOK = 'form';
const dateText = (v) => (v ? new Date(v).toLocaleDateString() : '');

/** Content of the identity card at the top of the page. */
export function StaffIdentity({ mode, values, onChange, isAdmin = false, hasLeft = false, emailOnly = false }) {
  const create = mode === 'create';
  const view = mode === 'view';
  const arattaiOn = !hasLeft && !emailOnly && values.arattaiSignIn === true && !!(values.phone || '').trim();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {view ? (
        <div className="sm:col-span-2">
          <h1 className="text-3xl font-extrabold text-brand-text tracking-tight break-words">{values.name}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            {hasLeft && <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">Left</span>}
            {values.worksInPreschool && <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-primary/10 text-brand-primary border border-brand-primary/20">Preschool</span>}
            {values.worksInTuition && <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-secondary/10 text-brand-secondary border border-brand-secondary/20">Tuition</span>}
          </div>
        </div>
      ) : (
        <Field label="Full name" look={LOOK} required={create} className="sm:col-span-2">
          <TextInput value={values.name} onChange={(v) => onChange('name', v)} className="w-full text-base font-bold" placeholder="Enter full name" required={create} />
        </Field>
      )}

      {create && (
        <div className="sm:col-span-2">
          <p className="mb-1 text-xs font-medium text-brand-text-dim" id="signin-label">How will they sign in?</p>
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
                aria-checked={values.signIn === id}
                onClick={() => onChange('signIn', id)}
                className={`text-left px-3 py-2 rounded-lg border transition-colors ${values.signIn === id ? 'border-brand-primary bg-brand-primary/10' : 'border-brand-card-border hover:border-brand-primary/50'}`}
              >
                <span className={`block text-sm font-bold ${values.signIn === id ? 'text-brand-primary' : 'text-brand-text'}`}>{label}</span>
                <span className="block text-[11px] text-brand-text-dim">{hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {view ? (
        <FieldValue label="Mobile number">
          {values.phone ? formatPhones(values.phone) : ''}
          {isAdmin && arattaiOn && <span className="block text-[11px] font-normal text-brand-text-dim">Can sign in with an Arattai code</span>}
        </FieldValue>
      ) : (
        <PhoneField
          look={LOOK}
          label={create ? (values.signIn === SIGN_IN.ARATTAI ? 'Mobile number' : 'Mobile number (optional)') : 'Mobile number'}
          required={create && values.signIn === SIGN_IN.ARATTAI}
          value={values.phone}
          onChange={(v) => onChange('phone', v)}
          inputClassName="w-full bg-brand-bg border border-brand-card-border rounded-lg px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-colors"
        />
      )}

      {create ? (
        <Field label={values.signIn === SIGN_IN.EMAIL ? 'Login email' : 'Email (optional)'} look={LOOK} required={values.signIn === SIGN_IN.EMAIL} hint={values.signIn === SIGN_IN.EMAIL ? 'They sign in with this email.' : undefined}>
          <TextInput type="email" value={values.email} onChange={(v) => onChange('email', v)} className="w-full" placeholder="e.g. staff@school.com" required={values.signIn === SIGN_IN.EMAIL} />
        </Field>
      ) : (
        <FieldValue label="Email">{values.email}</FieldValue>
      )}

      {mode === 'edit' && isAdmin && emailOnly && (
        <p className="sm:col-span-2 text-xs text-brand-text-dim">
          Signs in with email. Admins and front office can't use an Arattai code, because their accounts reach fees.
        </p>
      )}
      {mode === 'edit' && isAdmin && !emailOnly && (
        <div className="sm:col-span-2">
          <label className="flex items-start gap-2 text-brand-text cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={arattaiOn}
              disabled={hasLeft || !(values.phone || '').trim()}
              onChange={(e) => onChange('arattaiSignIn', e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-primary"
            />
            <span>
              <span className="font-semibold">Allow sign-in with an Arattai code</span>
              <span className="block text-xs text-brand-text-dim">
                {hasLeft
                  ? 'Marked as left. Mark them as returned first.'
                  : (values.phone || '').trim()
                  ? 'This teacher can sign in with a code sent on Arattai to the mobile number above, as their own account (teacher access).'
                  : 'Add a mobile number first. The code is sent to it.'}
              </span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

function ProgramBoxes({ values, onChange }) {
  return (
    <div className="flex gap-4">
      <label className="flex items-center gap-2 cursor-pointer bg-black/5 dark:bg-white/5 border border-brand-card-border px-3 py-2 rounded-lg hover:border-brand-primary transition-colors">
        <input type="checkbox" checked={!!values.worksInPreschool} onChange={(e) => onChange('worksInPreschool', e.target.checked)} className="w-4 h-4 rounded text-brand-primary focus:ring-brand-primary cursor-pointer" />
        <span className="text-sm font-bold text-brand-text">Preschool</span>
      </label>
      <label className="flex items-center gap-2 cursor-pointer bg-black/5 dark:bg-white/5 border border-brand-card-border px-3 py-2 rounded-lg hover:border-brand-secondary transition-colors">
        <input type="checkbox" checked={!!values.worksInTuition} onChange={(e) => onChange('worksInTuition', e.target.checked)} className="w-4 h-4 rounded text-brand-secondary focus:ring-brand-secondary cursor-pointer" />
        <span className="text-sm font-bold text-brand-text">Tuition</span>
      </label>
    </div>
  );
}

/** The section cards, in the order every staff screen shows them. Put inside <ProfileGrid>. */
export function StaffSections({ mode, values, onChange, canSeeFinancials = false, onSuggest, suggesting = false }) {
  const create = mode === 'create';
  const view = mode === 'view';
  const programs = [values.worksInPreschool && 'Preschool', values.worksInTuition && 'Tuition'].filter(Boolean).join(', ');
  return (
    <>
      <SectionCard title="Employment Details" icon={Briefcase} padded>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {view ? (
            <>
              <FieldValue label="Designation">{values.designation || 'Staff Member'}</FieldValue>
              <FieldValue label="Joining Date">{dateText(values.joiningDate)}</FieldValue>
              <FieldValue label="Program Assignment" className="sm:col-span-2" empty="None">{programs}</FieldValue>
              <FieldValue label="Wing / Unit" className="capitalize" empty="None">{values.wing}</FieldValue>
            </>
          ) : (
            <>
              <Field label="Designation" look={LOOK}>
                <TextInput value={values.designation} onChange={(v) => onChange('designation', v)} className="w-full" placeholder="e.g. Lead Teacher" />
              </Field>
              <Field label="Joining Date" look={LOOK}>
                <TextInput type="date" value={values.joiningDate} onChange={(v) => onChange('joiningDate', v)} className="w-full" />
              </Field>
              <fieldset className="sm:col-span-2">
                <legend className="mb-1 text-xs font-medium text-brand-text-dim">Program Assignment</legend>
                <ProgramBoxes values={values} onChange={onChange} />
              </fieldset>
              {!create && (
                <Field label="Wing / Unit" look={LOOK}>
                  <Select value={values.wing ?? ''} onChange={(v) => onChange('wing', v)} className="w-full">
                    <option value="">None</option>
                    <option value="junior">Junior Wing</option>
                    <option value="senior">Senior Wing</option>
                    <option value="admin">Administration</option>
                    <option value="operations">Operations</option>
                  </Select>
                </Field>
              )}
            </>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Contact & Personal Details" icon={User} padded>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {view ? (
            <>
              <FieldValue label="Blood Group">{values.bloodGroup}</FieldValue>
              <FieldValue label="Home Address" className="sm:col-span-2">{values.address}</FieldValue>
            </>
          ) : (
            <>
              <Field label="Blood Group" look={LOOK}>
                <TextInput value={values.bloodGroup} onChange={(v) => onChange('bloodGroup', v)} className="w-full" placeholder="e.g. O+, A-" />
              </Field>
              <Field label="Home Address" look={LOOK} className="sm:col-span-2">
                <Textarea rows={2} value={values.address} onChange={(v) => onChange('address', v)} className="w-full resize-none" placeholder="Street Address, City, State" />
              </Field>
            </>
          )}

          <div className="sm:col-span-2 mt-2 border-t border-brand-card-border pt-4">
            <h4 className="text-sm font-semibold text-brand-text flex items-center gap-2 mb-3">
              <Star size={16} className="text-yellow-500" aria-hidden="true" /> Astrological Details
            </h4>
            {view ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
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
                <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <p className="text-xs font-medium text-brand-text-dim">Calculated details:</p>
                    <Button variant="primary" size="sm" icon={Star} onClick={onSuggest} loading={suggesting} className="bg-yellow-500! hover:bg-yellow-600!">
                      Suggest Details
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Field label="Tamil Natchatram" look={LOOK}>
                      <Select value={values.nakshatra} onChange={(v) => onChange('nakshatra', v)} className="w-full">
                        <option value="">Select Nakshatra</option>
                        {TAMIL_NATCHATRAMS.map(n => <option key={n} value={n}>{n}</option>)}
                      </Select>
                    </Field>
                    <Field label="Tamil Month" look={LOOK}>
                      <Select value={values.tamilMonth} onChange={(v) => onChange('tamilMonth', v)} className="w-full">
                        <option value="">Select Month</option>
                        {TAMIL_MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
                      </Select>
                    </Field>
                    <Field label="Tamil Day" look={LOOK}>
                      <Select value={values.tamilDay} onChange={(v) => onChange('tamilDay', v)} className="w-full">
                        <option value="">Select Day</option>
                        {Array.from({ length: 32 }, (_, i) => i + 1).map(d => <option key={d} value={d.toString()}>{d}</option>)}
                      </Select>
                    </Field>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Emergency Information" icon={Phone} padded>
        {view ? (
          <FieldValue label="Emergency Contact Details" empty="None listed">{values.emergencyContact}</FieldValue>
        ) : (
          <Field label="Emergency Contact Details" look={LOOK}>
            <TextInput value={values.emergencyContact} onChange={(v) => onChange('emergencyContact', v)} className="w-full" placeholder="e.g. Jane Doe (Spouse) - 9876543210" />
          </Field>
        )}
      </SectionCard>

      {(create || canSeeFinancials) && (
        <SectionCard title="Financial & Wallet Info" icon={DollarSign} padded>
          <div className="p-4 rounded-xl border flex items-center gap-4 bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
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
        </SectionCard>
      )}
    </>
  );
}
