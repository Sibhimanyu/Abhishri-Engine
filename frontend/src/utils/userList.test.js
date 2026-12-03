import { describe, it, expect } from 'vitest';
import { userRows, staffLinkFor, addStaffLinkFor } from './userList';

const staff = {
  'owner@x.in': { name: 'Owner', email: 'owner@x.in' },
  Gen1: { name: 'Kala', arattaiSignIn: true },
  Gen2: { name: 'Sathya', email: 'office@x.in' },
  Gone: { name: 'Ravi', email: 'ravi@x.in', status: 'left' },
};
const users = {
  'owner@x.in': { isAdmin: true },
  'office@x.in': { email: 'office@x.in', role: 'pro' },
  teacher_Gen1: { role: 'teacher', staffId: 'Gen1' },
  'ravi@x.in': { role: 'admin' },
  'stranger@x.in': { role: 'teacher', displayName: 'Stranger' },
  'kid@x.in': { role: 'student' },
};

describe('userRows', () => {
  const rows = Object.fromEntries(userRows(users, staff).map((r) => [r.id, r]));
  it('links each account to its staff record (by id, email field, or code account)', () => {
    expect(rows['owner@x.in'].staffId).toBe('owner@x.in');
    expect(rows['office@x.in'].staffId).toBe('Gen2');
    expect(rows.teacher_Gen1.staffId).toBe('Gen1');
    expect(rows['stranger@x.in'].staffId).toBeNull();
  });
  it('keeps the Super Admin flag apart from the admin role', () => {
    expect(rows['owner@x.in']).toMatchObject({ role: 'admin', superAdmin: true });
    expect(rows['ravi@x.in']).toMatchObject({ role: 'admin', superAdmin: false, hasLeft: true });
    expect(rows['office@x.in']).toMatchObject({ role: 'pro', superAdmin: false, name: 'Sathya' });
  });
  it('leaves out student and parent accounts', () => {
    expect(rows['kid@x.in']).toBeUndefined();
  });
  it('links to the profile, or to adding them as staff', () => {
    expect(staffLinkFor(rows['office@x.in'])).toBe('/staff?open=Gen2');
    expect(staffLinkFor(rows['stranger@x.in'])).toBeNull();
    expect(addStaffLinkFor({ email: 'A@x.in', name: 'A B' })).toBe('/staff?add=1&email=a%40x.in&name=A+B');
  });
});
