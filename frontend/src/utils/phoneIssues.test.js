import { describe, it, expect } from 'vitest';
import { phoneIssues, studentsWithPhoneIssues, staffPhoneIssue, STUDENT_PHONE_FIELDS } from './phoneIssues';

describe('phoneIssues', () => {
  it('lists each field that holds something we cannot read, with the text as typed', () => {
    const issues = phoneIssues({ fatherPhone: '98765 43210', motherPhone: '12345', emergencyPhone: 'U.K.-7818983457' }, STUDENT_PHONE_FIELDS);
    expect(issues).toEqual([
      { field: 'motherPhone', label: "Mother's phone", value: '12345', problem: '“12345” isn’t a number we can use' },
      { field: 'emergencyPhone', label: 'Emergency phone', value: 'U.K.-7818983457', problem: '“U.K.-7818983457” isn’t a number we can use' },
    ]);
  });

  it('accepts two numbers where two are allowed, but only one for the physician', () => {
    expect(phoneIssues({ fatherPhone: '+919876543210, +919123456789' }, STUDENT_PHONE_FIELDS)).toEqual([]);
    const [issue] = phoneIssues({ physicianPhone: '98765 43210 / 91234 56789' }, STUDENT_PHONE_FIELDS);
    expect(issue.field).toBe('physicianPhone');
    expect(issue.problem).toBe('Holds 2 numbers; this field takes one');
  });

  it('an empty field, or one with no number at all, is not a problem', () => {
    expect(phoneIssues({ fatherPhone: '', motherPhone: '-', emergencyPhone: undefined }, STUDENT_PHONE_FIELDS)).toEqual([]);
  });

  it('names every unreadable bit in a field', () => {
    const [issue] = phoneIssues({ fatherPhone: '12345 / 678' }, STUDENT_PHONE_FIELDS);
    expect(issue.problem).toBe('“12345”, “678” aren’t numbers we can use');
  });
});

describe('studentsWithPhoneIssues', () => {
  it('keeps only students with a problem, each with its issues', () => {
    const rows = studentsWithPhoneIssues([
      { id: 'a', name: 'Asha', fatherPhone: '98765 43210' },
      { id: 'b', name: 'Bala', motherPhone: '0422 123456' },
    ]);
    expect(rows.map(r => r.student.id)).toEqual(['b']);
    expect(rows[0].issues[0].label).toBe("Mother's phone");
  });
});

describe('staffPhoneIssue', () => {
  it('is null for a good number or none', () => {
    expect(staffPhoneIssue('+919876543210')).toBeNull();
    expect(staffPhoneIssue('')).toBeNull();
    expect(staffPhoneIssue(null)).toBeNull();
  });
  it('explains a bad or doubled number', () => {
    expect(staffPhoneIssue('98765')).toBe('“98765” isn’t a number we can use');
    expect(staffPhoneIssue('9876543210, 9123456789')).toBe('Holds 2 numbers; this field takes one');
  });
});
