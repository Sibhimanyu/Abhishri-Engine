// Sample students and staff for the "numbers that need fixing" views.
export * from '../form-harness/dataStub.js';
const students = [
  { id: 'stu000001', name: 'Aadhya K', programType: 'preschool', fatherName: 'Karthik', fatherPhone: '+919840011111' },
  { id: 'stu000002', name: 'Bharath S', programType: 'preschool', fatherName: 'Suresh', fatherPhone: '98400 2222', motherPhone: '+919840033333' },
  { id: 'stu000003', name: 'Charvi M', programType: 'preschool', motherName: 'Meena', motherPhone: '8122071413 (U.K.-7818983457)', physicianPhone: '9840044444 / 9840055555' },
  { id: 'stu000004', name: 'Dhruv R', programType: 'preschool', fatherName: 'Ravi', fatherPhone: '+919840066666', emergencyPhone: '0422 245678' },
];
const staff = { S1: '+919840011111', S2: '98765', S3: '+919811122233', S4: '9840044444, 9840077777', S5: '' };
export const onSnapshot = (ref, cb) => {
  if (ref.path === 'students') cb({ forEach: (f) => students.forEach(s => f({ id: s.id, data: () => s })), docs: [] });
  else cb({ docs: [], forEach: () => {}, exists: () => false, data: () => ({}) });
  return () => {};
};
export const getDocs = async (ref) => ref.path === 'staff'
  ? { docs: Object.entries(staff).map(([id, phone]) => ({ id, data: () => ({ phone }) })), empty: false, size: 5, forEach: () => {} }
  : { docs: [], empty: true, size: 0, forEach: () => {} };
