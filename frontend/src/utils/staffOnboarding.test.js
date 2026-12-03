import { describe, it, expect } from 'vitest';
import { planStaffOnboarding } from './staffOnboarding';

const base = { name: 'Lakshmi', email: '', phone: '', designation: 'Teacher' };
const newId = 'auto123';

describe('planStaffOnboarding', () => {
  it('Arattai code: needs a mobile; email optional; record gets its own id and sign-in on', () => {
    const p = planStaffOnboarding({ ...base, signInArattai: true, phone: '95665 62440' }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff).toMatchObject({ phone: '+919566562440', arattaiSignIn: true, emailSignIn: false, email: '' });
    expect(p.access).toBeUndefined();
  });

  it('Arattai role: appRole follows the tile (teacher by default, staff when picked; never admin/pro)', () => {
    const plan = (extra) => planStaffOnboarding({ ...base, signInArattai: true, phone: '95665 62440', ...extra }, { newId }).staff.appRole;
    expect(plan({})).toBe('teacher');
    expect(plan({ accessRole: 'staff' })).toBe('staff');
    expect(plan({ accessRole: 'admin' })).toBe('teacher');
    expect(plan({ accessRole: 'staff', signInEmail: true, email: 'a@b.in' })).toBe('staff');
  });

  it('Arattai code without a usable mobile is refused', () => {
    expect(planStaffOnboarding({ ...base, signInArattai: true }, { newId }).error).toMatch(/mobile number/i);
    expect(planStaffOnboarding({ ...base, signInArattai: true, phone: '98765' }, { newId }).error).toMatch(/“98765”/);
  });

  it('Arattai code refuses a mobile another active staff member already signs in with', () => {
    const p = planStaffOnboarding({ ...base, signInArattai: true, phone: '9566562440' }, { newId, signInPhones: { '+919566562440': 'Kala' } });
    expect(p.error).toMatch(/Kala/);
  });

  it('Email: needs a valid email; the record gets a generated id, emailSignIn and teacher (the server makes the account)', () => {
    const p = planStaffOnboarding({ ...base, signInEmail: true, email: ' Lakshmi@School.in ' }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff).toMatchObject({ email: 'lakshmi@school.in', arattaiSignIn: false, emailSignIn: true, appRole: 'teacher' });
    expect(p.access).toBeUndefined();
    expect(planStaffOnboarding({ ...base, signInEmail: true, email: '' }, { newId }).error).toMatch(/email/i);
    expect(planStaffOnboarding({ ...base, signInEmail: true, email: 'not-an-email' }, { newId }).error).toMatch(/email/i);
  });

  it('Email: the chosen role is written on the staff record; default is teacher', () => {
    const mk = (accessRole) => planStaffOnboarding({ ...base, signInEmail: true, email: 'a@b.in', accessRole }, { newId });
    expect(mk('pro').staff.appRole).toBe('pro');
    expect(mk('admin').staff.appRole).toBe('admin');
    expect(mk('staff').staff.appRole).toBe('staff');
    expect(mk(undefined).staff.appRole).toBe('teacher');
    expect(mk('bogus').staff.appRole).toBe('teacher');
    expect(mk('pro').staff.accessRole).toBeUndefined();
  });

  it('Front office or admin with an Arattai code is refused (email only)', () => {
    const p = planStaffOnboarding({ ...base, signInEmail: true, signInArattai: true, email: 'a@b.in', phone: '9566562440', accessRole: 'admin' }, { newId });
    expect(p.error).toMatch(/email only/i);
  });

  it('No app login: nothing required beyond the name; no access', () => {
    const p = planStaffOnboarding({ ...base, signInEmail: false }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff.arattaiSignIn).toBe(false);
    expect(p.staff.emailSignIn).toBe(false);
    expect(p.staff.appRole).toBeUndefined();
  });

  it('Email and Arattai together: generated id, both sign-ins on', () => {
    const p = planStaffOnboarding({ ...base, signInEmail: true, signInArattai: true, email: 'a@b.in', phone: '9566562440' }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff).toMatchObject({ arattaiSignIn: true, emailSignIn: true, phone: '+919566562440' });
    expect(p.staff.signInEmail).toBeUndefined();
    expect(planStaffOnboarding({ ...base, signInEmail: true, signInArattai: true, email: 'a@b.in' }, { newId }).error).toMatch(/mobile/i);
    expect(planStaffOnboarding({ ...base, signInEmail: true, signInArattai: true, phone: '9566562440' }, { newId }).error).toMatch(/email/i);
  });

  it('always needs a name, and checks an optional phone too', () => {
    expect(planStaffOnboarding({ ...base, name: ' ', signInEmail: false }, { newId }).error).toMatch(/name/i);
    expect(planStaffOnboarding({ ...base, signInEmail: false, phone: '12345' }, { newId }).error).toMatch(/“12345”/);
  });

  it('never uses the email as the id', () => {
    expect(planStaffOnboarding({ ...base, signInEmail: true, email: 'a@b.in' }, {}).error).toMatch(/id/);
  });

  it('refuses an email another staff record already has', () => {
    expect(planStaffOnboarding({ ...base, signInEmail: true, email: 'A@b.in' }, { newId, emailTakenBy: { 'a@b.in': 'Kala' } }).error).toMatch(/Kala/);
  });
});
