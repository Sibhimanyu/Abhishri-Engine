// Stand-ins for ../firebase, firebase/firestore, firebase/functions and utils/firestoreRead, so the
// Staff notifications and Staff phone numbers pages render with realistic sample data.
// Switches (URL query): ?on=1 notifications on, ?group=1 an Arattai group set.
import { DEFAULT_MESSAGES } from '../../../functions/src/shared/staffMessages.mjs';

const q = new URLSearchParams(location.search);
const approved = (key, extra = {}) => ({ arattai: { status: 'approved', templateId: `tpl_${key}`, submittedText: DEFAULT_MESSAGES[key], ...extra } });
const day = { toDate: () => new Date(2026, 10, 24) };

const docs = {
  'configs/arattai_notify': { enabled: q.get('on') === '1', appUrl: '', groupId: q.get('group') ? '120363025@g.us' : '', phoneMap: { 'lakshmi@abhishri.in': '919811122233' } },
  'configs/arattai_main': { mode: 'sandbox' },
  'configs/staff_messages': {
    approvalRequested: approved('approvalRequested'),
    approvalDecidedApproved: approved('approvalDecidedApproved', { pending: { templateId: 'tpl_new', status: 'under_review', submittedAt: day } }),
    approvalOutcomeApproved: approved('approvalOutcomeApproved'),
    accessRequest: { arattai: { status: 'under_review', templateId: 'tpl_access', submittedText: DEFAULT_MESSAGES.accessRequest } },
    signInCode: approved('signInCode'),
  },
};
const held = [{ id: 'h1', at: day, results: { arattai: { status: 'off' } } }, { id: 'h2', at: day, results: { arattai: { status: 'off' } } }, { id: 'h3', at: day, results: { arattai: { status: 'off' } } }];

// Settings > Notification log: one of each source (the first is an old entry without channel/source).
let lm = 0;
const L = (id, o) => ({ id, at: { toDate: () => new Date(2026, 10, 24, 10, 0 - (lm += 40)) }, ...o });
const sentLog = [
  L('l1', { kind: 'access request', title: 'Meena asked for access', audience: 'admins', results: { arattai: { status: 'sent', mode: 'live' } } }),
  L('l2', { channel: 'arattai', source: 'sign-in code', title: 'Sign-in code', audience: '+91 98••• ••344', results: { arattai: { status: 'sent', mode: 'live' } } }),
  L('l3', { channel: 'arattai', source: 'inbox reply', title: 'Your child is welcome to join the Saturday session from 10 am.', audience: '+919840011111', results: { arattai: { status: 'sent', mode: 'live' } } }),
  L('l4', { channel: 'arattai', source: 'broadcast', title: 'Dear Parent, the school will remain closed on Monday for a local holiday.', audience: '120 recipients', recipients: 120, sentCount: 117, failedCount: 3, results: { arattai: { status: 'partial', mode: 'live', sent: 117, failed: [{ to: '+91 90••• ••003', error: 'Not on Arattai' }] } } }),
  L('l5', { channel: 'whatsapp', source: 'whatsapp', title: 'Fee receipt attached, thank you.', audience: '+919822233344', results: { whatsapp: { status: 'failed', error: 'Template window closed' } } }),
  L('l6', { channel: 'arattai', source: 'staff notification', kind: 'approval requested', title: 'Approval requested', audience: 'admins', results: { arattai: { status: 'off', reason: 'Not sent: staff notifications are switched off' } } }),
];

const A = (id, mins, o) => ({ id, timestamp: { toDate: () => new Date(2026, 10, 24, 10, 0 - mins) }, ...o });
const auditLog = [
  A('a1', 5, { action: 'FEE_PLAN_UPDATED', module: 'fees_accounting', targetName: 'Asha Menon', performedBy: 'sathya@abhishri.in', details: { changed: ['amount: 1200 -> 1500'] } }),
  A('a2', 90, { action: 'EXPENSE_DELETED', module: 'fees_accounting', targetName: 'Stationery', performedBy: 'vineetha@abhishri.in', details: {} }),
  A('a3', 200, { action: 'STAFF_ONBOARDED', module: 'staff_directory', targetName: 'Kala S', performedBy: 'vineetha@abhishri.in', details: { role: 'staff' } }),
];
const person = (o) => ({ role: 'teacher', isAdmin: false, phoneSource: null, staffId: null, phone: null, ...o });
const recipients = [
  person({ email: 'vineetha@abhishri.in', name: 'Vineetha', role: 'admin', isAdmin: true, phone: '919840011111', phoneSource: 'staff record', staffId: 'S1' }),
  person({ email: 'arun@abhishri.in', name: 'Arun Kumar', role: 'admin', isAdmin: true }),
  person({ email: 'sathya@abhishri.in', name: 'Sathya', role: 'admin', isAdmin: true, staffId: 'S2' }),
  person({ email: 'lakshmi@abhishri.in', name: 'Lakshmi R', phone: '919811122233', phoneSource: 'staff record', staffId: 'S3' }),
  person({ email: 'meena@abhishri.in', name: 'Meena' }),
  person({ email: '', name: 'Kala', phone: '919840044444', phoneSource: 'staff record', staffId: 'S4' }),
  person({ email: '', name: 'Ravi', staffId: 'S5' }),
];

export const firestore = {};
export const functions = {};
export const doc = (_db, ...parts) => ({ path: parts.join('/') });
export const collection = (_db, ...parts) => ({ path: parts.join('/') });
export const query = (c, ...parts) => ({ ...c, held: parts.some(p => p.w) });
export const where = (field) => ({ w: field === 'results.arattai.status' });
export const orderBy = () => ({});
export const limit = () => ({});
export const startAfter = () => ({});
export const deleteField = () => null;
export const setDoc = async () => {};
export const updateDoc = async () => {};
export const getDoc = async (ref) => ({ exists: () => ref.path in docs, data: () => docs[ref.path] });
// Settings > Users: accounts and the staff records they belong to.
const people = {
  allowed_users: {
    'vineetha@abhishri.in': { isAdmin: true },
    'info@abhishri.in': { email: 'info@abhishri.in', role: 'pro', isAdmin: false },
    'staff@abhishri.in': { role: 'teacher' },
    teacher_Gen7: { role: 'staff', staffId: 'Gen7', name: 'Kala S' },
    'newcomer@gmail.com': { role: 'teacher', displayName: 'Newcomer' },
  },
  staff: {
    'vineetha@abhishri.in': { name: 'Vineetha', email: 'vineetha@abhishri.in' },
    'info@abhishri.in': { name: 'Sathya', email: 'info@abhishri.in' },
    'staff@abhishri.in': { name: 'Shared staff login', email: 'staff@abhishri.in' },
    Gen7: { name: 'Kala S', phone: '+919822233344', arattaiSignIn: true, appRole: 'staff' },
  },
  unauthorized_logins: { 'priya@gmail.com': { email: 'priya@gmail.com', displayName: 'Priya M', timestamp: day } },
};
const snapOf = (m) => { const list = Object.entries(m).map(([id, d]) => ({ id, data: () => d })); return { docs: list, forEach: (f) => list.forEach(f) }; };
export const onSnapshot = (ref, cb) => {
  if (ref.path === 'notification_log') cb({ docs: (ref.held ? held : sentLog).map(h => ({ id: h.id, data: () => h })) });
  else if (people[ref.path]) cb(snapOf(people[ref.path]));
  else cb({ docs: [], forEach: () => {}, exists: () => ref.path in docs, data: () => docs[ref.path] });
  return () => {};
};
export const httpsCallable = (_f, name) => async () => ({
  data: name === 'listStaffNotificationRecipients' ? { recipients, mode: 'sandbox' } : {},
});

// Imported by other Settings pages, which this harness never exercises.
const none = () => ({});
export const addDoc = async () => ({ id: 'x' });
export const arrayUnion = none;
export const collectionGroup = none;
export const deleteDoc = async () => {};
// The Activity log reads pages: the sample entries once, then nothing.
export const getDocs = async (q) => {
  const list = q?.path === 'audit_logs' ? auditLog : q?.path === 'notification_log' ? sentLog : [];
  return { docs: list.map(h => ({ id: h.id, data: () => h })), empty: !list.length, size: list.length, forEach: () => {} };
};
export const serverTimestamp = none;
export const writeBatch = () => ({ set: none, update: none, delete: none, commit: async () => {} });
export const getFunctions = none;
export const initializeFirestore = none;
export const persistentLocalCache = none;
export const persistentMultipleTabManager = none;
export const connectFirestoreEmulator = none;
export const enableNetwork = async () => {};
export const disableNetwork = async () => {};
export const auth = {};
export const emailLinkSettings = {};
export const googleProvider = {};
export const rtdb = {};
export const storage = {};

// firebase/database (Smart campus devices): a few sample devices.
const areas = {
  hall: { name: 'Main hall', devices: { l1: { name: 'Ceiling lights', domain: 'light' }, f1: { name: 'Fan 1', domain: 'fan' }, ac: { name: 'AC', domain: 'climate', hidden: true } } },
  office: { name: 'Office', devices: { l2: { name: 'Desk lamp', domain: 'light' }, s1: { name: 'Door sensor', domain: 'binary_sensor' } } },
};
export const ref = (_db, path = '') => ({ path });
export const onValue = (r, cb) => { cb({ val: () => (r.path === 'modules/smart_campus/areas' ? areas : null) }); return () => {}; };
export const update = async () => {};
