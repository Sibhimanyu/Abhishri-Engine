// node --test src/shared/attendanceKey.test.mjs
import test from "node:test";
import assert from "node:assert";
import { attendanceKey, personIdOf, attendancePath, byPerson } from "./attendanceKey.mjs";

// Realtime Database keys can't hold these (nor ASCII control characters).
const FORBIDDEN = [".", "#", "$", "[", "]", "/"];
const isSafeKey = (k) => k.length > 0 && !/[.#$[\]/\x00-\x1f\x7f]/.test(k);

test("email ids become safe keys", () => {
  const key = attendanceKey("sibhi.gv@gmail.com");
  assert.ok(isSafeKey(key), key);
  assert.strictEqual(key, "sibhi%2Egv@gmail%2Ecom");
});

test("generated ids come out unchanged", () => {
  for (const id of ["Xk3pQ9wLm2Rt7vB1nZcA", "abc123", "student_01", "a-b_c"]) {
    assert.strictEqual(attendanceKey(id), id);
    assert.strictEqual(personIdOf(id), id);
  }
});

test("every forbidden character is encoded and decodes back", () => {
  for (const ch of FORBIDDEN) {
    const id = `a${ch}b`;
    const key = attendanceKey(id);
    assert.ok(isSafeKey(key), `${JSON.stringify(id)} -> ${key}`);
    assert.strictEqual(personIdOf(key), id);
  }
  const all = `x${FORBIDDEN.join("")}\x00\x1f\x7fy`;
  assert.ok(isSafeKey(attendanceKey(all)));
  assert.strictEqual(personIdOf(attendanceKey(all)), all);
});

test("round-trips ids that already contain the escape character or look encoded", () => {
  for (const id of ["50%off@x.in", "a%2Eb", "%", "%%2E%", "first,last@x.in", "o'neil+tag@sub.example.co.in"]) {
    const key = attendanceKey(id);
    assert.ok(isSafeKey(key), key);
    assert.strictEqual(personIdOf(key), id);
  }
  // Distinct ids never share a key.
  assert.notStrictEqual(attendanceKey("a.b"), attendanceKey("a%2Eb"));
});

test("refuses an empty or missing id rather than writing to the day node", () => {
  for (const bad of ["", null, undefined, 42]) {
    assert.throws(() => attendanceKey(bad), TypeError);
  }
});

test("attendancePath builds the day node and one person's record", () => {
  assert.strictEqual(attendancePath("staff", "2026-12-03"), "modules/staff_directory/attendance/2026-12-03");
  assert.strictEqual(
      attendancePath("staff", "2026-12-03", "sibhi.gv@gmail.com"),
      "modules/staff_directory/attendance/2026-12-03/sibhi%2Egv@gmail%2Ecom"
  );
  // Student keys stay byte-identical to what was always stored.
  assert.strictEqual(
      attendancePath("students", "2026-12-03", "Xk3pQ9wLm2Rt7vB1nZcA"),
      "modules/student_directory/attendance/2026-12-03/Xk3pQ9wLm2Rt7vB1nZcA"
  );
});

test("attendancePath refuses unknown kinds and malformed dates", () => {
  assert.throws(() => attendancePath("parents", "2026-12-03"), TypeError);
  for (const bad of ["", "2026-12-3", "2026/12/03", "../x", undefined]) {
    assert.throws(() => attendancePath("staff", bad), TypeError);
  }
});

test("byPerson maps a day's stored keys back to person ids", () => {
  const day = {
    "sibhi%2Egv@gmail%2Ecom": { status: "present" },
    "Xk3pQ9wLm2Rt7vB1nZcA": { status: "late", note: "bus" },
  };
  assert.deepStrictEqual(byPerson(day), {
    "sibhi.gv@gmail.com": { status: "present" },
    "Xk3pQ9wLm2Rt7vB1nZcA": { status: "late", note: "bus" },
  });
  assert.deepStrictEqual(byPerson(null), {});
  assert.deepStrictEqual(byPerson(undefined), {});
});
