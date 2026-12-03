// Stand-ins for ../firebase, firebase/firestore, firebase/functions and utils/firestoreRead, so the
// Staff notifications and Staff phone numbers pages render with realistic sample data.
// Switches (URL query): ?on=1 notifications on, ?group=1 an Arattai group set.
import { DEFAULT_MESSAGES } from '../../../functions/src/shared/staffMessages.mjs';

const q = new URLSearchParams(location.search);
const approved = (key, extra = {}) => ({ arattai: { status: 'approved', templateId: `tpl_${key}`, submittedText: DEFAULT_MESSAGES[key], ...extra } });
const day = { toDate: () => new Date(2026, 10, 24) };

const docs = {
  'allowed_users/lakshmi@abhishri.in': { email: 'lakshmi@abhishri.in', displayName: 'Lakshmi R', role: 'teacher', isAdmin: false },
  'staff/kala_auto1': { name: 'Kala S', email: '', designation: 'Assistant', phone: '+91 98222 33344', joiningDate: '2025-01-10', worksInPreschool: true, arattaiSignIn: true, appRole: 'staff' },
  'staff/lakshmi@abhishri.in': { name: 'Lakshmi R', email: 'lakshmi@abhishri.in', designation: 'Lead Teacher', phone: '+91 98111 22233', joiningDate: '2024-06-03', bloodGroup: 'O+', worksInPreschool: true, worksInTuition: false, dob: '1990-02-14', birthTime: '06:30', birthCity: 'Chennai', nakshatra: 'Rohini', tamilMonth: 'Masi', tamilDay: '2', address: '12 Gandhi Road, Chennai', emergencyContact: 'Ravi (Spouse) - 9876543210', arattaiSignIn: true },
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

const person = (o) => ({ role: 'teacher', isAdmin: false, phoneSource: null, staffId: null, overridePhone: null, phone: null, ...o });
const recipients = [
  person({ email: 'vineetha@abhishri.in', name: 'Vineetha', role: 'admin', isAdmin: true, phone: '919840011111', phoneSource: 'staff record', staffId: 'S1' }),
  person({ email: 'arun@abhishri.in', name: 'Arun Kumar', role: 'admin', isAdmin: true, phone: '919840022222', phoneSource: 'user account' }),
  person({ email: 'sathya@abhishri.in', name: 'Sathya', role: 'admin', isAdmin: true, staffId: 'S2' }),
  person({ email: 'lakshmi@abhishri.in', name: 'Lakshmi R', phone: '919811122233', phoneSource: 'override', overridePhone: '919811122233', staffId: 'S3' }),
  person({ email: 'meena@abhishri.in', name: 'Meena', phone: '919840033333', phoneSource: 'user account' }),
  person({ email: '', name: 'Kala', phone: '919840044444', phoneSource: 'staff record', staffId: 'S4' }),
  person({ email: '', name: 'Ravi', staffId: 'S5' }),
];

export const firestore = {};
export const functions = {};
export const doc = (_db, ...parts) => ({ path: parts.join('/') });
export const collection = (_db, ...parts) => ({ path: parts.join('/') });
export const query = (c) => c;
export const where = () => ({});
export const orderBy = () => ({});
export const limit = () => ({});
export const deleteField = () => null;
export const setDoc = async () => {};
export const updateDoc = async () => {};
export const getDoc = async (ref) => ({ exists: () => ref.path in docs, data: () => docs[ref.path] });
export const onSnapshot = (ref, cb) => {
  if (ref.path === 'notification_log') cb({ docs: held.map(h => ({ id: h.id, data: () => h })) });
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
export const getDocs = async () => ({ docs: [], empty: true, size: 0, forEach: () => {} });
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
