import { describe, it, expect } from 'vitest';
import { accessRoleOf, roleIsEmailOnly, arattaiAccessOptions, emailSignInOf, planAccessSave, accessAuditEntry, roleOf } from './userAccess';

describe('userAccess', () => {
  it('shows Super Admin (isAdmin) people as Admin', () => {
    expect(accessRoleOf({ role: 'teacher', isAdmin: true })).toBe('admin');
    expect(accessRoleOf({ role: 'admin' })).toBe('admin');
    expect(accessRoleOf({ role: 'pro' })).toBe('pro');
    expect(accessRoleOf({})).toBe('staff');
    expect(accessRoleOf(null)).toBeNull();
  });

  it('email-only roles', () => {
    expect(roleIsEmailOnly('pro')).toBe(true);
    expect(roleIsEmailOnly('admin')).toBe(true);
    expect(roleIsEmailOnly('teacher')).toBe(false);
  });

  it('the role shown: the staff record first, else the email account (older records)', () => {
    expect(roleOf({ appRole: 'pro' }, { role: 'teacher' })).toBe('pro');
    expect(roleOf({}, { isAdmin: true })).toBe('admin');
  });

  it('email sign-in: the record says so, else the account exists', () => {
    expect(emailSignInOf({ emailSignIn: false }, { role: 'teacher' })).toBe(false);
    expect(emailSignInOf({ emailSignIn: true }, null)).toBe(true);
    expect(emailSignInOf({}, { role: 'teacher' })).toBe(true);
    expect(emailSignInOf({}, null)).toBe(false);
  });
});

describe('Arattai roles', () => {
  it('offers Teacher and Staff; Front office and Admin are shut with the email-only reason', () => {
    const o = arattaiAccessOptions();
    expect(o.map((r) => [r.value, !!r.disabled])).toEqual([['teacher', false], ['staff', false], ['pro', true], ['admin', true]]);
    expect(o[2].reason).toMatch(/email only/);
  });
});

describe('planAccessSave (writes the staff record only)', () => {
  const office = { email: 'office@x.in', name: 'Sathya' };
  const proAccount = { role: 'pro' };

  it('an unchanged older record: writes its current state, no audit', () => {
    const p = planAccessSave({ profile: office, emailAccount: proAccount, form: { email: 'office@x.in', emailSignIn: true, arattaiSignIn: false, accessRole: 'pro' } });
    expect(p).toEqual({ error: null, fields: { emailSignIn: true, arattaiSignIn: false, appRole: 'pro' }, audit: null });
  });

  it('a role change is recorded with before/after', () => {
    const p = planAccessSave({ profile: office, emailAccount: proAccount, form: { email: 'office@x.in', emailSignIn: true, accessRole: 'teacher' } });
    expect(p.fields.appRole).toBe('teacher');
    expect(p.audit).toEqual({ role: { from: 'pro', to: 'teacher' } });
  });

  it('an email-only role switches the Arattai code off', () => {
    const p = planAccessSave({ profile: { ...office, arattaiSignIn: true, phone: '9800000001' }, emailAccount: { role: 'teacher' }, form: { email: 'office@x.in', phone: '9800000001', emailSignIn: true, arattaiSignIn: true, accessRole: 'admin' } });
    expect(p.fields).toEqual({ emailSignIn: true, arattaiSignIn: false, appRole: 'admin' });
    expect(p.audit).toEqual({ role: { from: 'teacher', to: 'admin' }, arattaiSignIn: { from: true, to: false } });
  });

  it('code sign-in only: Teacher or Staff; needs a phone', () => {
    const base = { profile: { name: 'Kala' }, emailAccount: null };
    expect(planAccessSave({ ...base, form: { phone: '9800000001', arattaiSignIn: true, accessRole: 'staff' } }).fields).toEqual({ emailSignIn: false, arattaiSignIn: true, appRole: 'staff' });
    expect(planAccessSave({ ...base, form: { phone: '9800000001', arattaiSignIn: true, accessRole: 'pro' } }).fields.appRole).toBe('teacher');
    expect(planAccessSave({ ...base, form: { phone: '', arattaiSignIn: true, accessRole: 'teacher' } }).fields).toEqual({ emailSignIn: false, arattaiSignIn: false });
  });

  it('turning email sign-in on needs a valid email', () => {
    expect(planAccessSave({ profile: {}, emailAccount: null, form: { email: 'nope', emailSignIn: true, accessRole: 'teacher' } }).error).toMatch(/email/);
    const p = planAccessSave({ profile: { email: 'a@x.in' }, emailAccount: null, form: { email: 'A@x.in ', emailSignIn: true, accessRole: 'teacher' } });
    expect(p.fields).toEqual({ emailSignIn: true, arattaiSignIn: false, appRole: 'teacher' });
    expect(p.audit).toEqual({ role: { from: null, to: 'teacher' }, emailSignIn: { from: false, to: true } });
  });

  it('no sign-in at all: no role is written', () => {
    const p = planAccessSave({ profile: { email: 'a@x.in' }, emailAccount: null, form: { email: 'a@x.in', emailSignIn: false, accessRole: 'teacher' } });
    expect(p.fields).toEqual({ emailSignIn: false, arattaiSignIn: false });
    expect(p.audit).toBeNull();
  });

  it('the audit entry is about the staff record', () => {
    expect(accessAuditEntry({ staffId: 'S1', name: 'Kala', changes: { role: { from: 'teacher', to: 'staff' } }, performedBy: 'a@x.in' }))
      .toEqual({ action: 'USER_ACCESS_UPDATED', module: 'staff_directory', targetId: 'S1', targetName: 'Kala', staffId: 'S1', performedBy: 'a@x.in', details: { role: { from: 'teacher', to: 'staff' } } });
  });
});
