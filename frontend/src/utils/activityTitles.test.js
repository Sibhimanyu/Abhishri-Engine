import { describe, it, expect } from 'vitest';
import { changeTitle, readable } from './activityTitles';

describe('changeTitle', () => {
  it('words the known actions as sentences', () => {
    expect(changeTitle('STAFF_ONBOARDED')).toBe('Added a staff member');
    expect(changeTitle('EXPENSE_DELETED')).toBe('Deleted an expense');
    expect(changeTitle('PAYMENT_LOGGED')).toBe('Recorded a fee payment');
    expect(changeTitle('ARATTAI_CONTACTS_IMPORTED')).toBe('Imported Arattai contacts');
  });
  it('puts the person in an access change', () => {
    expect(changeTitle('USER_ACCESS_UPDATED', { targetName: 'Asha' })).toBe("Changed Asha's access");
    expect(changeTitle('USER_ACCESS_UPDATED')).toBe("Changed someone's access");
  });
  it('plain verbs use the module', () => {
    expect(changeTitle('UPDATE', { module: 'Fees' })).toBe('Updated a fee entry');
    expect(changeTitle('DELETE')).toBe('Deleted an entry');
  });
  it('unknown actions read as sentence case, never as codes', () => {
    expect(changeTitle('STAFF_PHONE_VERIFIED')).toBe('Staff phone verified');
    expect(changeTitle('')).toBe('Changed something');
    expect(readable('ALL_CAPS_THING')).toBe('All caps thing');
  });
});
