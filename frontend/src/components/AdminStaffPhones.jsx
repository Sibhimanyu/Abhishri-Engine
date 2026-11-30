import { useState, useEffect } from 'react';
import { doc, setDoc, updateDoc, deleteField } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from '../firebase';
import { planPhoneChange, phoneSourceLabel } from '../utils/staffPhones';
import { Phone, RefreshCw, AlertCircle } from 'lucide-react';

// Settings > Staff phone numbers: the Arattai number of every staff member and app user.
// The server (functions/src/arattai/notify.js listRecipients) says which number it would use
// and where it came from. Edits go to the staff record when there is one (planPhoneChange).

const inputClass = 'w-full bg-brand-bg border border-brand-card-border rounded-md py-1 px-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary text-brand-text';
const ghost = 'text-xs font-medium text-brand-primary hover:underline disabled:opacity-50';

// Applies a plan from planPhoneChange: the staff record, and any override to drop or set.
async function applyPlan(plan) {
  if (plan.staff) await updateDoc(doc(firestore, 'staff', plan.staff.id), { phone: plan.staff.phone });
  if (plan.override) {
    const { email, phone } = plan.override;
    await setDoc(doc(firestore, 'configs', 'arattai_notify'), { phoneMap: { [email]: phone || deleteField() } }, { merge: true });
  }
}

function Row({ r, onChange }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (plan) => {
    if (plan.error) { setError(plan.error); return; }
    setBusy(true);
    try { await applyPlan(plan); setEditing(false); setError(''); await onChange(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const start = () => { setValue(r.phone || ''); setError(''); setEditing(true); };
  const moveable = r.staffId && r.overridePhone;

  return (
    <li className="px-4 py-3 grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_auto] gap-x-4 gap-y-1.5 items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium text-brand-text truncate">{r.name || r.email} {r.isAdmin && <span className="text-[11px] font-bold text-brand-primary ml-1">Admin</span>}</p>
        <p className="text-[11px] text-brand-text-dim truncate">{r.email || 'No app login'}{r.staffId ? '' : ' · no staff record'}</p>
      </div>
      <div className="min-w-0">
        {editing ? (
          <div className="flex items-center gap-2 flex-wrap">
            <input aria-label={`Phone for ${r.name || r.email}`} autoFocus value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); run(planPhoneChange(r, value)); } }} placeholder="98765 43210" className={`${inputClass} max-w-[11rem]`} />
            <button type="button" disabled={busy} onClick={() => run(planPhoneChange(r, value))} className="text-xs font-bold text-brand-primary disabled:opacity-50">Save</button>
            {r.phone && <button type="button" disabled={busy} onClick={() => run(planPhoneChange(r, ''))} className="text-xs font-medium text-red-500 disabled:opacity-50">Remove</button>}
            <button type="button" onClick={() => setEditing(false)} className="text-xs text-brand-text-dim">Cancel</button>
          </div>
        ) : r.phone ? (
          <p className="text-sm text-brand-text"><span className="font-mono">{r.phone}</span> <span className="text-[11px] text-brand-text-dim">· {phoneSourceLabel(r.phoneSource)}</span></p>
        ) : (
          <p className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400"><AlertCircle size={13} /> No number, won’t get messages</p>
        )}
        {error && <p className="text-[11px] text-red-500">{error}</p>}
        {!editing && moveable && (
          <p className="text-[11px] text-brand-text-dim mt-0.5">A number set here overrides the staff record. <button type="button" disabled={busy} onClick={() => run(planPhoneChange(r, r.overridePhone))} className="text-brand-primary font-medium hover:underline disabled:opacity-50">Move to staff record</button></p>
        )}
      </div>
      <div className="sm:text-right">{!editing && <button type="button" onClick={start} className={ghost}>{r.phone ? 'Edit' : 'Add number'}</button>}</div>
    </li>
  );
}

export default function AdminStaffPhones() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchRows = () => httpsCallable(functions, 'listStaffNotificationRecipients')().then(res => res.data.recipients || []);
  const load = async () => {
    setLoading(true);
    try { setRows(await fetchRows()); setError(''); }
    catch (err) { setError(err.message); setRows(r => r || []); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchRows().then(setRows).catch(err => { setError(err.message); setRows([]); }); }, []);

  const missing = (rows || []).filter(r => !r.phone).length;

  return (
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Phone size={18} className="text-brand-primary" />
        <h3 className="font-semibold text-brand-text text-lg">Staff phone numbers</h3>
        <button type="button" onClick={load} disabled={loading} className="ml-auto flex items-center gap-1.5 bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 text-brand-text px-3 py-1.5 rounded-md font-medium text-xs transition-colors disabled:opacity-50">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      <p className="text-xs text-brand-text-dim">The Arattai number each person’s messages go to. Changing a number updates their staff record; the staff directory shows the same number.</p>
      {error && <div className="p-3 rounded-md text-sm font-medium border bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20">Couldn’t load: {error}</div>}
      {rows === null ? <p className="text-sm text-brand-text-dim">Loading…</p> : (
        <>
          <p className="text-xs text-brand-text-dim">{rows.length} people · {missing} without a number</p>
          <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
            {rows.map(r => <Row key={r.staffId || r.email} r={r} onChange={load} />)}
          </ul>
        </>
      )}
    </div>
  );
}
