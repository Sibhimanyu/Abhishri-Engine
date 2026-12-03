import { CenteredSpinner } from './Spinner';
import { useState, useEffect } from 'react';
import { collection, query, onSnapshot, doc, deleteDoc, orderBy } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { firestore, auth, functions, emailLinkSettings } from '../firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { Search, UserPlus, AlertCircle, Clock, Mail, ChevronRight } from 'lucide-react';
import { notify } from '../ui/dialogs';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { controlClass } from '../ui/styles';
import { userRows, staffLinkFor, addStaffLinkFor } from '../utils/userList';

// Settings > Users: everyone who can sign in, read-only. Access (role, sign-in methods) is
// changed on each person's staff profile, which every row opens
// (docs/adr/0008-staff-record-is-the-person.md).

// Addresses that are certainly Google accounts sign in with the Google button and need no
// password. Anything else (e.g. @abhishriacademy.in on Zoho Mail) needs one.
const isGmail = (email) => /@(gmail|googlemail)\.com$/i.test(email || '');

// Being given access creates no sign-in account. This makes one for the address (if it's
// on the access list and has none) and has Firebase email the "Set your password" link,
// which lands on AuthAction. Sending it doesn't affect the admin's own session.
async function sendPasswordSetupEmail(email) {
  await httpsCallable(functions, 'prepareStaffPasswordSetup')({ email });
  await sendPasswordResetEmail(auth, email, emailLinkSettings);
}

const ROLE_LABELS = { admin: 'Admin', pro: 'Front office', teacher: 'Teacher', staff: 'Staff' };
const badge = 'text-xs font-semibold px-2.5 py-1 rounded-md border whitespace-nowrap';

function RoleBadge({ row }) {
  if (row.superAdmin) return <span className={`${badge} bg-brand-primary/10 text-brand-primary border-brand-primary/20`}>Super Admin</span>;
  if (row.role === 'admin') return <span className={`${badge} bg-brand-primary/10 text-brand-primary border-brand-primary/20`}>Admin</span>;
  return <span className={`${badge} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700`}>{ROLE_LABELS[row.role] || row.role}</span>;
}

function Row({ row, busy, onPasswordLink }) {
  const link = staffLinkFor(row);
  return (
    <li className="px-4 py-3 flex items-center gap-3">
      <div aria-hidden="true" className="w-8 h-8 rounded-full bg-brand-secondary/20 flex items-center justify-center text-brand-secondary font-bold shrink-0">
        {(row.name || row.email || '?').charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-brand-text text-sm break-words">{row.name || row.email || 'Unknown name'}</span>
          <RoleBadge row={row} />
          {row.hasLeft && <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">Left</span>}
        </div>
        <p className="text-xs text-brand-text-dim break-words mt-0.5">
          {row.email || 'Code on Arattai'}
          {!row.staffId && <span className="text-amber-700 dark:text-amber-300"> · No staff record</span>}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {row.email && !isGmail(row.email) && (
          <button type="button" onClick={() => onPasswordLink(row.email)} disabled={busy} title="Emails a link to set (or reset) their password" className="min-h-[40px] px-2 text-brand-text-dim hover:text-brand-primary disabled:opacity-50" aria-label={`Email ${row.email} a password link`}>
            <Mail size={16} />
          </button>
        )}
        {link ? (
          <Link to={link} className="min-h-[40px] inline-flex items-center gap-1 text-sm font-medium text-brand-primary hover:text-brand-primary-hover">
            Open profile <ChevronRight size={14} />
          </Link>
        ) : (
          <Link to={addStaffLinkFor(row)} className="min-h-[40px] inline-flex items-center gap-1 text-sm font-medium text-brand-primary hover:text-brand-primary-hover">
            Add as staff <ChevronRight size={14} />
          </Link>
        )}
      </div>
    </li>
  );
}

export default function AdminUserPermissions() {
  const [users, setUsers] = useState(null);
  const [staff, setStaff] = useState(null);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { ok, text }

  useEffect(() => {
    const toMap = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    const fail = (what, set) => (err) => { console.error(`Failed to load ${what}:`, err); set((v) => v || {}); };
    const unsubs = [
      onSnapshot(query(collection(firestore, 'allowed_users')), (snap) => setUsers(toMap(snap)), fail('allowed_users', setUsers)),
      onSnapshot(query(collection(firestore, 'staff')), (snap) => setStaff(toMap(snap)), fail('staff', setStaff)),
      onSnapshot(query(collection(firestore, 'unauthorized_logins'), orderBy('timestamp', 'desc')),
        (snap) => setPendingRequests(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        (err) => console.error('Failed to load access requests:', err)),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  if (users === null || staff === null) return <CenteredSpinner />;

  const rows = userRows(users, staff);
  const term = searchTerm.trim().toLowerCase();
  const shown = rows.filter((r) => !term || (r.name || '').toLowerCase().includes(term) || (r.email || '').toLowerCase().includes(term));
  const known = new Set(rows.map((r) => r.email).filter(Boolean));
  const pending = pendingRequests.filter((req) => !known.has(String(req.email || '').toLowerCase()));

  const dismissRequest = async (id) => {
    try {
      await deleteDoc(doc(firestore, 'unauthorized_logins', id));
    } catch (err) {
      notify(`Couldn't dismiss the request: ${err.message}`, 'error');
    }
  };

  const onPasswordLink = async (email) => {
    setBusy(true);
    try {
      await sendPasswordSetupEmail(email);
      setNotice({ ok: true, text: `We emailed ${email} a link to set a new password.` });
    } catch (err) {
      console.error('Password setup email failed', err);
      notify("Couldn't send the email. Try again in a few minutes.", 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <Alert tone={notice.ok ? 'success' : 'error'} icon={notice.ok ? Mail : undefined} onDismiss={() => setNotice(null)}>{notice.text}</Alert>
      )}

      {pending.length > 0 && (
        <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-orange-200 dark:border-orange-800/50 flex items-center gap-2 bg-orange-100/50 dark:bg-orange-900/30 text-orange-800 dark:text-orange-200 font-bold">
            <AlertCircle size={18} className="text-orange-600 dark:text-orange-400" />
            Pending Access Requests ({pending.length})
          </div>
          <div className="divide-y divide-orange-200/50 dark:divide-orange-800/30">
            {pending.map((req) => {
              const date = req.timestamp?.toDate ? req.timestamp.toDate() : null;
              return (
                <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-col min-w-0">
                    <span className="font-bold text-brand-text">{req.displayName || 'Unknown User'}</span>
                    <span className="text-sm text-brand-text-dim break-words">{req.email}</span>
                    {date && <span className="text-xs text-brand-text-dim flex items-center gap-1 mt-0.5"><Clock size={12} /> {date.toLocaleString()}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={() => dismissRequest(req.id)}>Dismiss</Button>
                    <Link to={addStaffLinkFor({ email: req.email, name: req.displayName })} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary text-white text-sm font-medium px-3 py-2 hover:bg-brand-primary-hover">
                      <UserPlus size={16} /> Add as staff
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="border border-brand-card-border rounded-xl overflow-hidden">
        <div className="p-4 border-b border-brand-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-brand-text-dim">Everyone who can sign in. To change someone&apos;s access, open their staff profile and press Edit.</p>
          <div className="relative sm:w-64 shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
            <input type="text" placeholder="Search by name or email..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} aria-label="Search users" className={`${controlClass} pl-9 w-full`} />
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="px-4 py-12 text-center text-brand-text-dim text-sm">No users found matching your search.</div>
        ) : (
          <ul className="divide-y divide-brand-card-border">
            {shown.map((row) => <Row key={row.id} row={row} busy={busy} onPasswordLink={onPasswordLink} />)}
          </ul>
        )}
      </div>
    </div>
  );
}
