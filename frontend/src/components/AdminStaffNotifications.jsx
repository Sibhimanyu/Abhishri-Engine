import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { doc, setDoc, deleteField, collection, query, where, limit, onSnapshot } from 'firebase/firestore';
import { getDoc } from '../utils/firestoreRead';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from '../firebase';
import StaffNotifyTable from './StaffNotifyTable';
import { EVENTS, testSendPlan } from '../../../functions/src/shared/staffMessages.mjs';
import { isNotifyOff, heldBack } from '../utils/staffNotifyStatus';
import { staffNotifyMatrix } from '../utils/staffNotifyMatrix';
import { BellRing, Send, AlertCircle, ChevronDown } from 'lucide-react';

// Settings > Staff notifications: one on/off switch, then who gets which message.
// Settings live in configs/arattai_notify (read by functions/src/arattai/notify.js); each
// message's wording and Arattai template are edited in the template builder.

const inputClass = 'w-full bg-brand-bg border border-brand-card-border rounded-md py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary text-brand-text';
const callable = (name) => httpsCallable(functions, name);
const settingsRef = () => doc(firestore, 'configs', 'arattai_notify');

export default function AdminStaffNotifications() {
  const [cfg, setCfg] = useState({ enabled: false, appUrl: '', groupId: '' });
  const [cfgLoaded, setCfgLoaded] = useState(false);
  const [draft, setDraft] = useState({ appUrl: '', groupId: '' });
  const [mode, setMode] = useState(null);
  const [people, setPeople] = useState(null);
  const [overrides, setOverrides] = useState(null);
  const [heldLog, setHeldLog] = useState([]);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState(null);

  const say = (text, ok = true) => setMessage({ text, ok });

  useEffect(() => {
    getDoc(settingsRef()).then(snap => {
      setCfgLoaded(true); // a missing document is a real answer: switched off
      if (!snap.exists()) return;
      const data = snap.data();
      setCfg(c => ({ ...c, enabled: data.enabled === true, appUrl: data.appUrl || '', groupId: data.groupId || '' }));
      setDraft({ appUrl: data.appUrl || '', groupId: data.groupId || '' });
    }).catch(err => console.warn('Failed to load Arattai notification settings', err));
    getDoc(doc(firestore, 'configs', 'arattai_main')).then(snap => setMode(snap.exists() && snap.data().mode === 'live' ? 'live' : 'sandbox')).catch(() => {});
    callable('listStaffNotificationRecipients')().then(res => setPeople(res.data.recipients || []))
      .catch(err => { setPeople([]); say('Couldn’t load who the admins are: ' + err.message, false); });
    // Messages held back while off. No orderBy (that needs an index); the oldest is found client side.
    const offHeld = onSnapshot(query(collection(firestore, 'notification_log'), where('results.arattai.status', '==', 'off'), limit(200)),
      snap => setHeldLog(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      err => console.warn('Failed to load held-back notifications', err));
    const offWording = onSnapshot(doc(firestore, 'configs', 'staff_messages'),
      snap => setOverrides(snap.exists() ? snap.data() : {}),
      err => { console.warn('Failed to load staff message wording', err); setOverrides({}); });
    return () => { offHeld(); offWording(); };
  }, []);

  // Merged, so saving one setting never touches the phone overrides or the rest.
  const saveSettings = async (patch, done) => {
    setSaving(true);
    setMessage(null);
    try {
      await setDoc(settingsRef(), { ...patch, template: deleteField() }, { merge: true }); // `template`: the old single template, no longer used
      setCfg(c => ({ ...c, ...patch }));
      say(done);
    } catch (err) {
      say('Failed to save: ' + err.message, false);
    } finally {
      setSaving(false);
    }
  };

  const toggle = () => saveSettings({ enabled: !cfg.enabled }, cfg.enabled ? 'Staff notifications are off.' : 'Staff notifications are on.');
  const saveAdvanced = (e) => {
    e.preventDefault();
    const next = { appUrl: draft.appUrl.trim().replace(/\/+$/, ''), groupId: draft.groupId.trim() };
    setDraft(next);
    saveSettings(next, 'Advanced settings saved.');
  };

  const sendTest = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const res = await callable('sendStaffNotificationTest')();
      const r = res.data.results;
      const ok = ['admins', 'me'].every(k => r[k].status === 'sent');
      say(ok ? `Test sent${res.data.mode === 'sandbox' ? ' (sandbox, so nothing really went out)' : ''}. See the Notification log.` : 'The test didn’t fully go through (probably a missing phone). See the Notification log.', ok);
    } catch (err) {
      say('Test failed: ' + err.message, false);
    } finally {
      setChecking(false);
    }
  };

  const off = isNotifyOff(cfg);
  const held = heldBack(heldLog);
  const keys = Object.keys(EVENTS);
  const testPlan = testSendPlan(Object.fromEntries(keys.map(k => [k, overrides?.[k]?.arattai]).filter(([, v]) => v)));
  const matrix = staffNotifyMatrix({ people, groupId: cfg.groupId, overrides });

  return (
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-2">
        <BellRing size={18} className="text-brand-primary" />
        <h3 className="font-semibold text-brand-text text-lg">Staff notifications</h3>
      </div>

      <div className={`flex flex-wrap items-center gap-3 p-4 rounded-lg border ${cfgLoaded && off ? 'bg-amber-500/10 border-amber-500/30' : 'bg-brand-bg border-brand-card-border'}`}>
        <div className="flex-1 min-w-[220px]" role={cfgLoaded && off ? 'alert' : undefined}>
          <p className="text-sm font-bold text-brand-text">Send staff notifications on Arattai</p>
          {cfgLoaded && off ? (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-px" />
              <span>Staff notifications are off. Nothing is being sent to staff on Arattai.
                {held.count > 0 && ` ${held.count}${held.count >= 200 ? '+' : ''} message${held.count === 1 ? '' : 's'} held back${held.since ? ` since ${held.since.toLocaleDateString()}` : ''}.`}</span></p>
          ) : <p className="text-xs text-brand-text-dim mt-0.5">{cfgLoaded ? 'On. The messages below are sent as they happen.' : '…'}</p>}
        </div>
        <button type="button" role="switch" aria-checked={!off} aria-label="Send staff notifications on Arattai" disabled={!cfgLoaded || saving} onClick={toggle}
          className={`relative w-12 h-7 rounded-full transition-colors disabled:opacity-50 ${off ? 'bg-black/20 dark:bg-white/20' : 'bg-brand-primary'}`}>
          <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${off ? '' : 'translate-x-5'}`} />
        </button>
      </div>

      {message && (
        <div className={`p-3 rounded-md text-sm font-medium border ${message.ok ? 'bg-brand-primary/10 text-brand-primary border-brand-primary/20' : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20'}`}>{message.text}</div>
      )}

      <div className="space-y-2">
        <p className="text-[11px] text-brand-text-dim">Click a message to edit its wording. Each message is an Arattai template: Arattai reviews every change (usually within a day), and until it’s approved that message isn’t sent. Phone numbers are on <Link to="/settings/staff-phone-numbers" className="underline">Staff phone numbers</Link>.</p>
        <StaffNotifyTable matrix={matrix} loading={overrides === null} off={off} />
      </div>

      <div className="space-y-1.5">
        <button type="button" onClick={sendTest} disabled={checking || Boolean(testPlan.error)} className="flex items-center gap-2 bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 text-brand-text px-3 py-2 rounded-md font-medium text-sm transition-colors disabled:opacity-50">
          <Send size={14} /> Send a test
        </button>
        <p className={`text-xs ${testPlan.error ? 'text-amber-700 dark:text-amber-300' : 'text-brand-text-dim'}`}>
          {testPlan.error ? testPlan.error : `“Send a test” uses the “${testPlan.label}” template with sample values.`}
        </p>
      </div>

      <details className="group border border-brand-card-border rounded-lg">
        <summary className="flex items-center gap-2 px-4 py-3 cursor-pointer text-sm font-medium text-brand-text list-none">
          <ChevronDown size={16} className="transition-transform group-open:rotate-180" /> Advanced
        </summary>
        <form onSubmit={saveAdvanced} className="px-4 pb-4 space-y-4">
          <div className="space-y-2">
            <label htmlFor="arattai-app-url" className="text-sm font-medium text-brand-text">App address</label>
            <input id="arattai-app-url" type="text" value={draft.appUrl} onChange={e => setDraft({ ...draft, appUrl: e.target.value })} placeholder="https://abhishri-academy.web.app" className={inputClass} />
            <p className="text-xs text-brand-text-dim">Where the links in messages point. Leave empty for the default.</p>
          </div>
          {mode !== 'live' && (
            <div className="space-y-2">
              <label htmlFor="arattai-group" className="text-sm font-medium text-brand-text">Admins’ Arattai group ID (optional)</label>
              <input id="arattai-group" type="text" value={draft.groupId} onChange={e => setDraft({ ...draft, groupId: e.target.value })} placeholder="Leave empty to message each admin" className={inputClass} />
              <p className="text-xs text-brand-text-dim">When set, “All admins” messages go to this group instead of to each admin. Sandbox only: live Arattai can’t post to groups.</p>
            </div>
          )}
          <button type="submit" disabled={saving || !cfgLoaded} className="bg-brand-primary hover:bg-brand-primary-hover text-white px-5 py-2 rounded-md font-bold text-sm transition-colors disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
        </form>
      </details>
    </div>
  );
}
