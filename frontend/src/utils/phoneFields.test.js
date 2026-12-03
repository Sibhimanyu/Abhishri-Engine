import { describe, it, expect } from 'vitest';
import { phoneProblem, storePhoneFields } from './phoneFields';

describe('phoneProblem', () => {
  it('is quiet for usable input and blanks', () => {
    for (const raw of ['', '9566562440', '+91 95665 62440', '9626295565, 7806919175']) expect(phoneProblem(raw), raw).toBeNull();
  });
  it('names the part to fix', () => {
    expect(phoneProblem('9842689913, 865502456')).toMatch(/“865502456”/);
  });
  it('asks for one number where only one is allowed', () => {
    expect(phoneProblem('9626295565, 7806919175', { multiple: false })).toBe('Enter one number here.');
  });
});

describe('storePhoneFields', () => {
  it('stores changed fields as E.164', () => {
    const { updates, error } = storePhoneFields({ motherPhone: { label: "Mother's phone", value: '95665 62440' } }, { motherPhone: '' });
    expect(error).toBeNull();
    expect(updates).toEqual({ motherPhone: '+919566562440' });
  });
  it('leaves untouched fields exactly as stored, even if they have problems', () => {
    const original = { emergencyPhone: '9842689913, 865502456' };
    const { updates, error } = storePhoneFields({ emergencyPhone: { label: 'Emergency', value: '9842689913, 865502456' } }, original);
    expect(error).toBeNull();
    expect(updates.emergencyPhone).toBe('9842689913, 865502456');
  });
  it('refuses a changed field that still has a problem, naming it', () => {
    const { updates, error } = storePhoneFields({ fatherPhone: { label: "Father's phone", value: '98765' } }, {});
    expect(updates).toBeNull();
    expect(error).toMatch(/^Father's phone: “98765”/);
  });
});
