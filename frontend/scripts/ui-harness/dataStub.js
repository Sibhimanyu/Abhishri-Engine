// The Settings harness sample data, plus the Realtime Database calls Attendance makes.
export * from '../settings-harness/dataStub.js';
import * as base from '../settings-harness/dataStub.js';

// Sample fees data for the ledger, wallets and staff profile screens (screens.mjs).
const ts = (y, m, d, h = 10) => { const at = new Date(y, m, d, h, 15); return { toDate: () => at, toMillis: () => at.getTime() }; };
const docs = {
  'students/stu_harness_01': { name: 'Aadhya Ramanathan', wing: 'preschool', fatherName: 'Ramanathan K', fatherPhone: '+91 98400 11111', admissionDate: '2026-06-01' },
  'students/stu_harness_01/fee_ledger/plan_details': {
    planId: 'p1', startMonth: 5, billingCycle: 12, academicStartYear: 2026,
    components: [
      { uid: 'c1', name: 'Tuition Fee', frequency: 'monthly', amount: 4500, baseAmount: 5000 },
      { uid: 'c2', name: 'Admission Fee', frequency: 'onetime', amount: 15000, baseAmount: 15000 },
      { uid: 'c3', name: 'Transport Fee', frequency: 'monthly', amount: 1500, baseAmount: 1500 },
    ],
  },
  'staff/st1': { name: 'Lakshmi Ramesh', designation: 'Lead Teacher', email: 'lakshmi@abhishri.in', phone: '+91 98111 22233', worksInPreschool: true, wing: 'junior', bloodGroup: 'B+', joiningDate: '2024-06-03', address: '12 Lake View Road, Velachery, Chennai', emergencyContact: 'Ramesh (Husband) - 98400 55555', arattaiSignIn: true },
};
const collections = {
  'students/stu_harness_01/transactions': [
    { id: 't1', type: 'incoming', amount: 15000, method: 'Cash', description: 'Admission', timestamp: ts(2026, 5, 3), breakdown: { '2026-c2': 15000 } },
    { id: 't2', type: 'incoming', amount: 12000, method: 'GPay/UPI', externalRef: '431234567890', description: 'June and July fees', timestamp: ts(2026, 6, 4), breakdown: { '2026-c1-June': 4500, '2026-c3-June': 1500, '2026-c1-July': 4500, '2026-c3-July': 1500 } },
    { id: 't3', type: 'discount', amount: 2000, method: 'Concession', description: 'Sibling concession', timestamp: ts(2026, 7, 1) },
  ],
  fee_plans: [{ id: 'p1', name: 'Nursery Regular 2026', billingCycle: 12, components: [{ uid: 'c1', name: 'Tuition Fee', frequency: 'monthly', amount: 5000 }, { uid: 'c2', name: 'Admission Fee', frequency: 'onetime', amount: 15000 }] }],
  staff: [
    { id: 'st1', name: 'Lakshmi Ramesh', designation: 'Lead Teacher', email: 'lakshmi@abhishri.in' },
    { id: 'st2', name: 'Meenakshi Sundaram Venkataraman', designation: 'Office Administrator and Accounts', email: 'meena@abhishri.in' },
    { id: 'st3', name: 'Kala', designation: 'Helper', status: 'left' },
  ],
  expenses: [
    { id: 'e1', source: 'staff_wallet', type: 'funding', staffId: 'st1', amount: 5000, category: 'Monthly Advance', details: 'November advance', timestamp: ts(2026, 10, 1) },
    { id: 'e2', source: 'staff_wallet', type: 'expense', staffId: 'st1', amount: 1240, category: 'Stationery', details: 'Chart paper and crayons for the art week', timestamp: ts(2026, 10, 12), attachmentUrl: '/logo-coral.png' },
    { id: 'e3', source: 'staff_wallet', type: 'expense', staffId: 'st2', amount: 650, category: 'Transport', details: 'Auto to the bank', timestamp: ts(2026, 10, 20) },
    { id: 'e4', source: 'staff_wallet', type: 'funding', staffId: 'st3', amount: 300, category: 'Reimbursement', details: '', timestamp: ts(2026, 9, 2) },
  ],
};
const snapOf = (path) => ({ id: path.split('/').pop(), exists: () => path in docs, data: () => docs[path] });
const listOf = (path) => {
  const rows = (collections[path] || []).map(({ id, ...d }) => ({ id, data: () => d }));
  return { docs: rows, empty: rows.length === 0, size: rows.length, forEach: (f) => rows.forEach(f) };
};
const known = (path) => path in docs || path in collections;
export const onSnapshot = (ref, cb, ...rest) => {
  if (!known(ref.path)) return base.onSnapshot(ref, cb, ...rest);
  cb(ref.path in docs ? snapOf(ref.path) : listOf(ref.path));
  return () => {};
};
export const getDoc = async (ref) => (ref.path in docs ? snapOf(ref.path) : base.getDoc(ref));
export const getDocs = async (ref) => (ref.path in collections ? listOf(ref.path) : base.getDocs(ref));
export const get = async () => ({ val: () => null, exists: () => false });
export const set = async () => {};
export const remove = async () => {};
