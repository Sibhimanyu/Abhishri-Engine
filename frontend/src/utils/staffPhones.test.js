import { describe, it, expect } from 'vitest';
import { planPhoneChange } from './staffPhones';

const withStaff = { email: 'lakshmi@x.in', staffId: 'S1', phone: '919800000004', phoneSource: 'staff record' };
const accountOnly = { email: 'meena@x.in', staffId: null, phone: null, phoneSource: null };

describe('planPhoneChange', () => {
  it('writes the staff record', () => {
    expect(planPhoneChange(withStaff, '98000 00005')).toEqual({ staff: { id: 'S1', phone: '+919800000005' } });
  });
  it('clears the staff phone', () => {
    expect(planPhoneChange(withStaff, '')).toEqual({ staff: { id: 'S1', phone: '' } });
  });
  it('rejects numbers it cannot use, saying which part', () => {
    expect(planPhoneChange(withStaff, '12345').error).toMatch(/“12345”/);
    expect(planPhoneChange(withStaff, '9800000005, 9800000006')).toEqual({ error: 'Enter one number here.' });
  });
  it('stores any typed form of the same mobile the same way', () => {
    for (const typed of ['9800000005', '098000 00005', '+91 98000 00005', '919800000005']) {
      expect(planPhoneChange(withStaff, typed).staff.phone, typed).toBe('+919800000005');
    }
  });
  it('someone with no staff record has nowhere to keep a number (no overrides any more)', () => {
    expect(planPhoneChange(accountOnly, '9800000006').error).toMatch(/no staff record/);
  });
});
