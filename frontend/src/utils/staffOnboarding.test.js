import { describe, it, expect } from 'vitest';
import { planStaffOnboarding, SIGN_IN } from './staffOnboarding';

const base = { name: 'Lakshmi', email: '', phone: '', designation: 'Teacher' };
const newId = 'auto123';

describe('planStaffOnboarding', () => {
  it('Arattai code: needs a mobile; email optional; record gets its own id and sign-in on', () => {
    const p = planStaffOnboarding({ ...base, signIn: SIGN_IN.ARATTAI, phone: '95665 62440' }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff).toMatchObject({ phone: '+919566562440', arattaiSignIn: true, email: '' });
    expect(p.access).toBeNull();
  });

  it('Arattai code without a usable mobile is refused', () => {
    expect(planStaffOnboarding({ ...base, signIn: SIGN_IN.ARATTAI }, { newId }).error).toMatch(/mobile number/i);
    expect(planStaffOnboarding({ ...base, signIn: SIGN_IN.ARATTAI, phone: '98765' }, { newId }).error).toMatch(/“98765”/);
  });

  it('Arattai code refuses a mobile another active staff member already signs in with', () => {
    const p = planStaffOnboarding({ ...base, signIn: SIGN_IN.ARATTAI, phone: '9566562440' }, { newId, signInPhones: { '+919566562440': 'Kala' } });
    expect(p.error).toMatch(/Kala/);
  });

  it('Email: needs a valid email; the email is the record id and gets teacher access', () => {
    const p = planStaffOnboarding({ ...base, signIn: SIGN_IN.EMAIL, email: ' Lakshmi@School.in ' }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('lakshmi@school.in');
    expect(p.staff).toMatchObject({ email: 'lakshmi@school.in', arattaiSignIn: false });
    expect(p.access).toEqual({ id: 'lakshmi@school.in', data: { email: 'lakshmi@school.in', displayName: 'Lakshmi', role: 'teacher' } });
    expect(planStaffOnboarding({ ...base, signIn: SIGN_IN.EMAIL, email: '' }, { newId }).error).toMatch(/email/i);
    expect(planStaffOnboarding({ ...base, signIn: SIGN_IN.EMAIL, email: 'not-an-email' }, { newId }).error).toMatch(/email/i);
  });

  it('No app login: nothing required beyond the name; no access', () => {
    const p = planStaffOnboarding({ ...base, signIn: SIGN_IN.NONE }, { newId });
    expect(p.error).toBeNull();
    expect(p.staffId).toBe('auto123');
    expect(p.staff.arattaiSignIn).toBe(false);
    expect(p.access).toBeNull();
  });

  it('always needs a name, and checks an optional phone too', () => {
    expect(planStaffOnboarding({ ...base, name: ' ', signIn: SIGN_IN.NONE }, { newId }).error).toMatch(/name/i);
    expect(planStaffOnboarding({ ...base, signIn: SIGN_IN.NONE, phone: '12345' }, { newId }).error).toMatch(/“12345”/);
  });
});
