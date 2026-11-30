import { describe, it, expect } from 'vitest';
import { identityOf, isUidIdentity, whoLabel } from './identity';

describe('identityOf', () => {
  it('uses the lowercased email when there is one', () => {
    expect(identityOf({ uid: 'u1', email: 'Meena@X.in' }, { displayName: 'Meena' })).toEqual({ id: 'meena@x.in', name: 'Meena' });
  });
  it('falls back to the uid and the account name for a teacher with no email', () => {
    expect(identityOf({ uid: 'teacher_Ab12', email: null }, { name: 'Lakshmi' })).toEqual({ id: 'teacher_Ab12', name: 'Lakshmi' });
  });
  it('is empty when nobody is signed in', () => {
    expect(identityOf(null, null)).toEqual({ id: '', name: '' });
  });
});

describe('isUidIdentity / whoLabel', () => {
  it('tells a uid from an email or the old placeholder', () => {
    expect(isUidIdentity('teacher_Ab12')).toBe(true);
    expect(isUidIdentity('a@b.in')).toBe(false);
    expect(isUidIdentity('unknown')).toBe(false);
    expect(isUidIdentity('')).toBe(false);
  });
  it('shows an email as is, a uid by its looked-up name, and otherwise "someone"', () => {
    expect(whoLabel('a@b.in')).toBe('a@b.in');
    expect(whoLabel('teacher_Ab12', 'Lakshmi')).toBe('Lakshmi');
    expect(whoLabel('teacher_Ab12', null)).toBe('someone');
    expect(whoLabel('unknown')).toBe('someone');
    expect(whoLabel(undefined)).toBe('someone');
  });
});
