import { describe, it, expect } from 'vitest';
import { normalizePhone, phonesIn, parsePhones, formatPhone, formatPhones, toStoredPhones, arattaiNumber, portalPhonesFor, hasPortalAccess } from '../../../functions/src/shared/phone.mjs';

/**
 * Parents sign in with an SMS code and Firebase reports their number as E.164; the
 * record holds whatever staff typed. If these disagree, a parent whose number is on
 * file is told it isn't registered.
 */
describe('normalizePhone', () => {
  it('reads the ways Indian mobiles get typed', () => {
    for (const raw of ['9876543210', '98765 43210', '098765-43210', '+91 98765 43210', '919876543210', '0091 9876543210', '(+91) 98765-43210']) {
      expect(normalizePhone(raw), raw).toBe('+919876543210');
    }
  });

  it('rejects numbers that cannot receive a code', () => {
    for (const raw of ['', null, undefined, 'N/A', '12345', '044 2345 6789', '5876543210', '98765432100']) {
      expect(normalizePhone(raw), String(raw)).toBeNull();
    }
  });

  it('keeps a foreign number when it is written with its country code', () => {
    expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100');
    expect(normalizePhone('+971 50 123 4567')).toBe('+971501234567');
  });
});

describe('phonesIn', () => {
  it('finds each number in a field holding two', () => {
    expect(phonesIn('98765 43210 / 91234 56789')).toEqual(['+919876543210', '+919123456789']);
    expect(phonesIn('9876543210, 9876543210')).toEqual(['+919876543210']);
    expect(phonesIn('9876543210 or 9123456789')).toEqual(['+919876543210', '+919123456789']);
  });
});

// Shapes found in real records (digits changed).
describe('parsePhones', () => {
  it('finds every number, however the field was typed', () => {
    expect(parsePhones('9626295565, 7806919175').phones).toEqual(['+919626295565', '+917806919175']);
    expect(parsePhones('9876543210 9123456789').phones).toEqual(['+919876543210', '+919123456789']);
    expect(parsePhones('Mob: 98765 43210 (office)').phones).toEqual(['+919876543210']);
  });

  it('reports what it could not use, as typed, so the form can say what to fix', () => {
    expect(parsePhones('9842689913, 865502456')).toEqual({ phones: ['+919842689913'], problems: ['865502456'] });
    expect(parsePhones('61413623633')).toEqual({ phones: [], problems: ['61413623633'] });
  });

  it('does not guess the country of a number labelled as foreign', () => {
    expect(parsePhones('8122071413 (U.K.-7818983457)')).toEqual({ phones: ['+918122071413'], problems: ['U.K.-7818983457'] });
  });

  it('treats placeholders as empty, not as problems', () => {
    for (const raw of ['', '-', 'N/A', null]) expect(parsePhones(raw), String(raw)).toEqual({ phones: [], problems: [] });
  });

  it('never drops a number the earlier split-on-separators reading found (portal sign-in depends on it)', () => {
    const earlier = (raw) => [...new Set(String(raw ?? '').split(/[,/;|&]|\bor\b/i).map(normalizePhone).filter(Boolean))];
    for (const raw of ['98765 43210 / 91234 56789', '9876543210 or 9123456789', '+91 98765 43210', 'Mob: 9876543210', '(+91) 98765-43210', '0091 9876543210', '+1 (415) 555-0100']) {
      const found = phonesIn(raw);
      for (const p of earlier(raw)) expect(found, raw).toContain(p);
    }
  });
});

describe('formatPhone / formatPhones', () => {
  it('shows Indian mobiles one way, whatever was stored', () => {
    for (const raw of ['9566562440', '09566562440', '919566562440', '+919566562440', '+91 95665 62440']) {
      expect(formatPhone(raw), raw).toBe('+91 95665 62440');
    }
    expect(formatPhone('+1 (415) 555-0100')).toBe('+14155550100');
  });

  it('formats each number in a field, and leaves unreadable text as it was', () => {
    expect(formatPhones('9626295565, 7806919175')).toBe('+91 96262 95565, +91 78069 19175');
    expect(formatPhones('984359843')).toBe('984359843');
  });
});

describe('toStoredPhones', () => {
  it('saves E.164 numbers joined by ", "', () => {
    expect(toStoredPhones('96262 95565 / 078069-19175')).toEqual({ value: '+919626295565, +917806919175', problems: [] });
    expect(toStoredPhones('')).toEqual({ value: '', problems: [] });
  });

  it('what it saves reads back the same everywhere (portal, Arattai, staff sign-in)', () => {
    const { value } = toStoredPhones('9566562440');
    expect(phonesIn(value)).toEqual(['+919566562440']);
    expect(arattaiNumber(value)).toBe(arattaiNumber('9566562440'));
  });
});

describe('portalPhonesFor', () => {
  const student = { fatherPhone: '98765 43210', motherPhone: '+91 91234 56789' };

  it('allows both parents when access was never changed', () => {
    expect(portalPhonesFor(student)).toEqual(['+919123456789', '+919876543210']);
    expect(hasPortalAccess(student, 'father')).toBe(true);
  });

  it('drops a parent whose access an admin removed, and only that parent', () => {
    expect(portalPhonesFor({ ...student, portalAccess: { father: false } })).toEqual(['+919123456789']);
    expect(portalPhonesFor({ ...student, portalAccess: { father: false, mother: false } })).toEqual([]);
  });

  it('keeps a shared number when only one of the two parents holding it is removed', () => {
    expect(portalPhonesFor({ fatherPhone: '9876543210', motherPhone: '9876543210', portalAccess: { mother: false } }))
      .toEqual(['+919876543210']);
  });

  it('ignores missing and unusable numbers', () => {
    expect(portalPhonesFor({ fatherPhone: '', motherPhone: 'N/A' })).toEqual([]);
    expect(portalPhonesFor(null)).toEqual([]);
  });
});
