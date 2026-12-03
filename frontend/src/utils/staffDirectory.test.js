import { describe, it, expect } from 'vitest';
import { directoryRows } from './staffDirectory';

const staff = (id, data) => [id, { id, ...data }];
const user = (id, data) => [id, { id, ...data }];
const rows = (s, u) => directoryRows(Object.fromEntries(s), Object.fromEntries(u));

describe('directoryRows', () => {
  it('one row per staff record, joined to its account by email', () => {
    const r = rows([staff('a@x.in', { name: 'Asha', email: 'a@x.in' })], [user('a@x.in', { email: 'a@x.in', isAdmin: true })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'a@x.in', name: 'Asha', email: 'a@x.in', hasProfile: true });
  });

  it('an Arattai sign-in account (no email) joins its staff record by staffId: no duplicate', () => {
    const r = rows(
      [staff('S1', { name: 'Tara', email: '', phone: '+918825622360' })],
      [user('teacher_S1', { staffId: 'S1', role: 'teacher', name: 'Tara', phone: '918825622360' })],
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'S1', name: 'Tara', email: '' });
  });

  it('an email account whose staff record has a generated id joins it by email', () => {
    const r = rows([staff('S2', { name: 'Ravi', email: 'Ravi@x.in' })], [user('ravi@x.in', { email: 'ravi@x.in' })]);
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe('S2');
  });

  it('an account with no staff record still gets a row, opened by its id', () => {
    const r = rows([], [user('new@x.in', { email: 'new@x.in', displayName: 'New Person' })]);
    expect(r).toEqual([expect.objectContaining({ id: 'new@x.in', name: 'New Person', email: 'new@x.in', hasProfile: false })]);
  });

  it('never shows a record id as the email', () => {
    const r = rows([staff('S3', { name: 'No Mail' })], [user('teacher_S9', { staffId: 'S9', name: 'Orphan' })]);
    expect(r.map((x) => x.email)).toEqual(['', '']);
  });

  it('skips student and parent accounts', () => {
    const r = rows([], [user('p', { role: 'student' }), user('q', { permissionGroup: 'parent' })]);
    expect(r).toEqual([]);
  });

  it('marks people who have left', () => {
    const r = rows([staff('S1', { name: 'Tara', status: 'left' })], [user('teacher_S1', { staffId: 'S1' })]);
    expect(r).toHaveLength(1);
    expect(r[0].hasLeft).toBe(true);
  });

  it('admins without a designation read as Administrator', () => {
    const r = rows([], [user('boss@x.in', { email: 'boss@x.in', isAdmin: true })]);
    expect(r[0].designation).toBe('Administrator');
  });
});
