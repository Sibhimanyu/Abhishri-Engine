// Where attendance lives in the Realtime Database, and how a person's id becomes a key there.
//
//   modules/staff_directory/attendance/{YYYY-MM-DD}/{key}
//   modules/student_directory/attendance/{YYYY-MM-DD}/{key}
//
// Realtime Database keys can't contain . # $ [ ] / or control characters, but most staff
// records are keyed by email (staff/sibhi.gv@gmail.com). So the key is the id with those
// characters, and the escape character % itself, written as %XX (upper-case hex):
//   sibhi.gv@gmail.com  -> sibhi%2Egv@gmail%2Ecom
// Generated ids (letters, digits, - and _) contain none of them and come out unchanged, so
// every student key, and every key ever stored, is byte-identical.
//
// Every reader and writer goes through here (web, functions; the iOS app mirrors it in
// AbhishriCore/AttendanceKey.swift). Never build these paths by hand.

const MODULES = { staff: "staff_directory", students: "student_directory" };

// The escape character first, so it can't be mistaken for an escape on the way back.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[%.#$[\]/\x00-\x1f\x7f]/g;
const ESCAPED = /%([0-9A-F]{2})/g;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const hex = (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");

/** The Realtime Database key for a person's id (staff email or generated id). */
export function attendanceKey(personId) {
  if (typeof personId !== "string" || personId === "") {
    throw new TypeError(`attendanceKey needs a person id, got ${JSON.stringify(personId)}`);
  }
  return personId.replace(UNSAFE, hex);
}

/** The person id a stored key stands for (the inverse of attendanceKey). */
export function personIdOf(key) {
  return String(key).replace(ESCAPED, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/**
 * The day node, or one person's record in it.
 * kind: 'staff' | 'students'; date: 'YYYY-MM-DD'; personId: optional.
 */
export function attendancePath(kind, date, personId) {
  const module = MODULES[kind];
  if (!module) throw new TypeError(`Unknown attendance kind ${JSON.stringify(kind)}`);
  if (typeof date !== "string" || !DATE_KEY.test(date)) {
    throw new TypeError(`Attendance date must be YYYY-MM-DD, got ${JSON.stringify(date)}`);
  }
  const day = `modules/${module}/attendance/${date}`;
  return personId === undefined ? day : `${day}/${attendanceKey(personId)}`;
}

/** A day node's value ({ key: record }) keyed by person id instead. Null gives {}. */
export function byPerson(dayValue) {
  return Object.fromEntries(Object.entries(dayValue || {}).map(([k, rec]) => [personIdOf(k), rec]));
}
