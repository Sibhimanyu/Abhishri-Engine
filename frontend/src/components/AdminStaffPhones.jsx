import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, updateDoc, deleteField, collection } from 'firebase/firestore';
import { getDocs } from '../utils/firestoreRead';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from '../firebase';
import { planPhoneChange, phoneSourceLabel } from '../utils/staffPhones';
import { staffPhoneIssue } from '../utils/phoneIssues';
import { formatPhone } from '../../../functions/src/shared/phone.mjs';
import { notificationsFor } from '../../../functions/src/shared/staffNotifyRules.mjs';
import { RefreshCw, AlertCircle } from 'lucide-react';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { controlClass } from '../ui/styles';

// Settings > Staff phone numbers: the Arattai number of every staff member and app user.
// The server (functions/src/arattai/notify.js listRecipients) says which number it would use
// and where it came from. Edits go to the staff record when there is one (planPhoneChange).

const inputClass = `w-full ${controlClass} py-1.5! font-mono`;
const ghost = 'text-xs font-medium text-brand-primary hover:underline disabled:opacity-50';

// Applies a plan from planPhoneChange: the staff record, and any override to drop or set.
async function applyPlan(plan) {
  if (plan.staff) await updateDoc(doc(firestore, 'staff', plan.staff.id), { phone: plan.staff.phone });
  if (plan.override) {
    const { email, phone } = plan.override;
    await setDoc(doc(firestore, 'configs', 'arattai_notify'), { phoneMap: { [email]: phone || deleteField() } }, { merge: true });
  }
}

function Row({ r, onChange, settings }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (plan) => {
    if (plan.error) { setError(plan.error); return; }
    setBusy(true);
    try { await applyPlan(plan); setEditing(false); setError(''); await onChange(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const start = () => { setValue(r.phone ? formatPhone(r.phone) : ''); setError(''); setEditing(true); };
  const moveable = r.staffId && r.overridePhone;
  // Same rule the server uses to say who is sent what (functions/src/shared/staffNotifyRules.mjs).
  const gets = settings ? notificationsFor({ isAdmin: r.isAdmin, groupId: settings.groupId, enabled: settings.enabled }) : [];

  return (
    <li className="px-4 py-3 grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_auto] gap-x-4 gap-y-1.5 items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium text-brand-text truncate">{r.name || r.email} {r.isAdmin && <span className="text-[11px] font-bold text-brand-primary ml-1">Admin</span>}</p>
        <p className="text-[11px] text-brand-text-dim truncate">{r.email || 'No app login'}{r.staffId ? '' : ' · no staff record'}</p>
      </div>
      <div className="min-w-0">
        {editing ? (
          <div className="flex items-center gap-2 flex-wrap">
            <input aria-label={`Phone for ${r.name || r.email}`} autoFocus value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); run(planPhoneChange(r, value)); } }} type="tel" inputMode="tel" placeholder="+91 98765 43210" className={`${inputClass} max-w-[11rem]`} />
            <Button variant="primary" size="sm" disabled={busy} onClick={() => run(planPhoneChange(r, value))}>Save</Button>
            {r.phone && <Button variant="danger" size="sm" disabled={busy} onClick={() => run(planPhoneChange(r, ''))}>Remove</Button>}
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        ) : r.phone ? (
          <p className="text-sm text-brand-text"><span className="font-mono">{formatPhone(r.phone)}</span> <span className="text-[11px] text-brand-text-dim">· {phoneSourceLabel(r.phoneSource)}</span></p>
        ) : (
          <p className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400"><AlertCircle size={13} /> No number, won’t get messages</p>
        )}
        {!editing && r.phoneIssue && (
          <p className="inline-flex items-start gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 mt-0.5"><AlertCircle size={13} className="shrink-0" /> Staff record needs fixing: {r.phoneIssue}</p>
        )}
        {error && <p className="text-[11px] text-red-500">{error}</p>}
        {!editing && moveable && (
          <p className="text-[11px] text-brand-text-dim mt-0.5">A number set here overrides the staff record. <button type="button" disabled={busy} onClick={() => run(planPhoneChange(r, r.overridePhone))} className="text-brand-primary font-medium hover:underline disabled:opacity-50">Move to staff record</button></p>
        )}
      </div>
      <div className="sm:text-right">{!editing && <button type="button" onClick={start} className={ghost}>{r.phone ? 'Edit' : 'Add number'}</button>}</div>
      {gets.length > 0 && (
        <ul aria-label={`Notifications for ${r.name || r.email}`} className={`sm:col-span-3 flex flex-wrap gap-1 ${r.phone ? '' : 'opacity-50'}`}>
          {gets.map(n => (
            <li key={n.id} className="text-[11px] px-1.5 py-0.5 rounded-full border border-brand-card-border bg-brand-bg text-brand-text-dim">{n.label}{n.via === 'group' ? ' (group)' : ''}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function AdminStaffPhones() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState(null);

  // The server says which number each person's messages use; the staff records say what is
  // stored there, so a number that can't be read shows as needing fixing on its row.
  const fetchRows = async () => {
    const [res, staffSnap] = await Promise.all([
      httpsCallable(functions, 'listStaffNotificationRecipients')(),
      getDocs(collection(firestore, 'staff')),
    ]);
    const storedPhone = Object.fromEntries(staffSnap.docs.map(d => [d.id, d.data().phone]));
    return (res.data.recipients || []).map(r => ({ ...r, phoneIssue: r.staffId ? staffPhoneIssue(storedPhone[r.staffId]) : null }));
  };
  const load = async () => {
    setLoading(true);
    try { setRows(await fetchRows()); setError(''); }
    catch (err) { setError(err.message); setRows(r => r || []); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    getDoc(doc(firestore, 'configs', 'arattai_notify')).then(snap => {
      const d = snap.exists() ? snap.data() : {};
      setSettings({ enabled: d.enabled === true, groupId: String(d.groupId || '').trim() });
    }).catch(() => setSettings(null));
  }, []);
  useEffect(() => { fetchRows().then(setRows).catch(err => { setError(err.message); setRows([]); }); }, []);

  const missing = (rows || []).filter(r => !r.phone).length;
  const needFixing = (rows || []).filter(r => r.phoneIssue).length;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-brand-text-dim">The Arattai number each person’s messages go to. Changing a number updates their staff record; the staff directory shows the same number.</p>
        <Button size="sm" icon={RefreshCw} onClick={load} loading={loading} className="shrink-0">
          Refresh
        </Button>
      </div>
      {error && <Alert tone="error">Couldn’t load: {error}</Alert>}
      {rows === null ? <p className="text-sm text-brand-text-dim">Loading…</p> : (
        <>
          <p className="text-xs text-brand-text-dim">{rows.length} people · {missing} without a number{needFixing > 0 && <span className="font-bold text-amber-600 dark:text-amber-400"> · {needFixing} {needFixing === 1 ? 'number needs' : 'numbers need'} fixing</span>}</p>
          {settings && (settings.enabled
            ? <p className="text-xs text-brand-text-dim">The chips are the notifications each person is sent{settings.groupId ? '; “(group)” ones go to the admins’ Arattai group instead' : ''}. Muted means they have no number yet.</p>
            : <p className="text-xs text-amber-700 dark:text-amber-300">Staff notifications are switched off, so nobody is sent anything. Switch them on in Staff notifications.</p>)}
          <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
            {rows.map(r => <Row key={r.staffId || r.email} r={r} onChange={load} settings={settings} />)}
          </ul>
        </>
      )}
    </div>
  );
}
