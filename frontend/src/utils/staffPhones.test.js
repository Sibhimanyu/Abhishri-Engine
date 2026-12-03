import { describe, it, expect } from 'vitest';
import { planPhoneChange, phoneSourceLabel } from './staffPhones';

const withStaff = { email: 'lakshmi@x.in', staffId: 'S1', phone: '919800000004', phoneSource: 'staff record' };
const accountOnly = { email: 'meena@x.in', staffId: null, phone: null, phoneSource: null };

describe('planPhoneChange', () => {
  it('writes the staff record when the person has one', () => {
    expect(planPhoneChange(withStaff, '98000 00005')).toEqual({ staff: { id: 'S1', phone: '+919800000005' }, override: null });
  });
  it('also drops an override that would otherwise win over the staff record', () => {
    const r = { ...withStaff, phoneSource: 'override', overridePhone: '919811111111' };
    expect(planPhoneChange(r, '9800000005')).toEqual({ staff: { id: 'S1', phone: '+919800000005' }, override: { email: 'lakshmi@x.in', phone: null } });
  });
  it('falls back to an override only without a staff record', () => {
    expect(planPhoneChange(accountOnly, '9800000006')).toEqual({ staff: null, override: { email: 'meena@x.in', phone: '+919800000006' } });
  });
  it('clears: staff phone for staff, the override otherwise', () => {
    expect(planPhoneChange(withStaff, '')).toEqual({ staff: { id: 'S1', phone: '' }, override: null });
    expect(planPhoneChange({ ...accountOnly, overridePhone: '919800000006' }, ' ')).toEqual({ staff: null, override: { email: 'meena@x.in', phone: null } });
  });
  it('moves an override into the staff record', () => {
    const r = { ...withStaff, phone: '919811111111', phoneSource: 'override', overridePhone: '919811111111' };
    expect(planPhoneChange(r, r.overridePhone)).toEqual({ staff: { id: 'S1', phone: '+919811111111' }, override: { email: 'lakshmi@x.in', phone: null } });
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
  it('cannot override someone with no email and no staff record', () => {
    expect(planPhoneChange({ email: '', staffId: null }, '9800000006')).toEqual({ error: 'This person has no email or staff record to save a number on.' });
  });
});

describe('phoneSourceLabel', () => {
  it('names where the number comes from', () => {
    expect(phoneSourceLabel('override')).toBe('set here');
    expect(phoneSourceLabel('staff record')).toBe('staff record');
    expect(phoneSourceLabel('user account')).toBe('user account');
    expect(phoneSourceLabel(null)).toBe('');
  });
});
