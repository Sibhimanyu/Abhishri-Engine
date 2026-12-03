// "Numbers that need fixing": stored phone fields that parsePhones can't fully read, or that
// hold more numbers than the field takes. Old numbers never block a save (phoneFields.js), so
// this is how admins find them; people fix them by hand, nothing changes on its own.
import { parsePhones } from '../../../functions/src/shared/phone.mjs';

// Father, mother and emergency may hold two numbers; the physician one.
export const STUDENT_PHONE_FIELDS = [
  { field: 'fatherPhone', label: "Father's phone", multiple: true },
  { field: 'motherPhone', label: "Mother's phone", multiple: true },
  { field: 'emergencyPhone', label: 'Emergency phone', multiple: true },
  { field: 'physicianPhone', label: 'Physician phone', multiple: false },
];

/** What's wrong with one stored value, in words, or null. */
function problemIn(raw, { multiple }) {
  const { phones, problems } = parsePhones(raw);
  if (problems.length) {
    const quoted = problems.map(p => `“${p}”`).join(', ');
    return problems.length === 1 ? `${quoted} isn’t a number we can use` : `${quoted} aren’t numbers we can use`;
  }
  if (!multiple && phones.length > 1) return `Holds ${phones.length} numbers; this field takes one`;
  return null;
}

/** [{ field, label, value, problem }] for each listed field of `record` that needs fixing. */
export function phoneIssues(record, fields) {
  return fields.flatMap(({ field, label, multiple }) => {
    const value = record?.[field];
    const problem = problemIn(value, { multiple });
    return problem ? [{ field, label, value: String(value), problem }] : [];
  });
}

/** [{ student, issues }] for the students whose phone fields need fixing, in the given order. */
export function studentsWithPhoneIssues(students) {
  return students
    .map(student => ({ student, issues: phoneIssues(student, STUDENT_PHONE_FIELDS) }))
    .filter(r => r.issues.length > 0);
}

/** A staff record's phone (one number) problem in words, or null. */
export function staffPhoneIssue(raw) {
  return problemIn(raw, { multiple: false });
}
