// The Settings harness sample data, plus the Realtime Database calls Attendance makes.
export * from '../settings-harness/dataStub.js';
export const get = async () => ({ val: () => null, exists: () => false });
export const set = async () => {};
export const remove = async () => {};
