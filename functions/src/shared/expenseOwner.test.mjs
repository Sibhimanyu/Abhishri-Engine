// node --test src/shared/expenseOwner.test.mjs
import test from "node:test";
import assert from "node:assert";
import { entererLookup, resolveEnteredBy, enteredByStaffId, isEnteredBy, backfillPlan } from "./expenseOwner.mjs";

// Live shape: older staff records are keyed by their email; newer ones have generated ids.
const staffById = {
  "asha@school.in": { name: "Asha", email: "asha@school.in" },
  "s_gen1": { name: "Ravi", email: "ravi@school.in" },
  "t1": { name: "Lakshmi" }, // code sign-in only, no email
  "left@school.in": { name: "Old", email: "left@school.in", status: "left" },
  // Two records claiming one email: never guessed.
  "dup@school.in": { name: "Dup A", email: "dup@school.in" },
  "s_dup2": { name: "Dup B", email: "DUP@school.in" },
};

test("entererLookup: what a loader reads to resolve who entered an expense", () => {
  assert.deepStrictEqual(entererLookup({ createdBy: "Asha@School.in " }), { ids: ["asha@school.in"], email: "asha@school.in" });
  assert.deepStrictEqual(entererLookup({ createdBy: "teacher_t1" }), { ids: ["t1"], email: "" });
  assert.deepStrictEqual(entererLookup({ createdByStaffId: "s_gen1", createdBy: "ravi@school.in" }), { ids: [], email: "" });
  assert.deepStrictEqual(entererLookup({}), { ids: [], email: "" });
});

test("createdByStaffId, when set, is the answer", () => {
  assert.deepStrictEqual(resolveEnteredBy({ createdByStaffId: "s_gen1", createdBy: "asha@school.in" }, staffById), { staffId: "s_gen1" });
  assert.equal(enteredByStaffId({ createdByStaffId: "gone", createdBy: "asha@school.in" }, {}), "gone");
});

test("an email resolves to the record keyed by it, or the one whose email field is it", () => {
  assert.equal(enteredByStaffId({ createdBy: "ASHA@school.in" }, staffById), "asha@school.in");
  assert.equal(enteredByStaffId({ createdBy: "ravi@school.in" }, staffById), "s_gen1");
  // Someone marked as left still entered what they entered.
  assert.equal(enteredByStaffId({ createdBy: "left@school.in" }, staffById), "left@school.in");
});

test("a code-sign-in account (createdBy = teacher_<staffId>) resolves to that record", () => {
  assert.equal(enteredByStaffId({ createdBy: "teacher_t1" }, staffById), "t1");
  assert.deepStrictEqual(resolveEnteredBy({ createdBy: "teacher_nope" }, staffById), { staffId: null, reason: "unresolved", candidates: [] });
});

test("unresolved and ambiguous give no staff id", () => {
  assert.deepStrictEqual(resolveEnteredBy({ createdBy: "stranger@x.in" }, staffById), { staffId: null, reason: "unresolved", candidates: [] });
  assert.deepStrictEqual(resolveEnteredBy({ createdBy: "" }, staffById), { staffId: null, reason: "noEnterer", candidates: [] });
  assert.deepStrictEqual(resolveEnteredBy({ createdBy: "dup@school.in" }, staffById), { staffId: null, reason: "ambiguous", candidates: ["dup@school.in", "s_dup2"] });
  assert.equal(enteredByStaffId({ createdBy: "dup@school.in" }, staffById), null);
  assert.equal(enteredByStaffId(null, staffById), null);
});

test("a wallet row's staffId is the wallet's owner, not who entered it", () => {
  // Finance funding Ravi's wallet: entered by Asha.
  assert.equal(enteredByStaffId({ source: "staff_wallet", type: "funding", staffId: "s_gen1", createdBy: "asha@school.in" }, staffById), "asha@school.in");
});

test("isEnteredBy: by staff id, or (older rows) by the createdBy email", () => {
  const me = { staffId: "s_gen1", email: "ravi@school.in" };
  assert.equal(isEnteredBy({ createdByStaffId: "s_gen1" }, me), true);
  assert.equal(isEnteredBy({ createdBy: "Ravi@school.in" }, me), true);
  assert.equal(isEnteredBy({ createdBy: "asha@school.in", createdByStaffId: "asha@school.in" }, me), false);
  // Code sign-in: no email, staff id only.
  const code = { staffId: "t1", email: null };
  assert.equal(isEnteredBy({ createdByStaffId: "t1", createdBy: "teacher_t1" }, code), true);
  assert.equal(isEnteredBy({ createdBy: "" }, code), false);
  assert.equal(isEnteredBy({ createdByStaffId: "t1" }, {}), false);
  assert.equal(isEnteredBy(null, me), false);
});

test("backfillPlan: rows missing createdByStaffId whose enterer resolves to exactly one record", () => {
  const expenses = [
    { id: "e1", createdBy: "asha@school.in", amount: 100 },
    { id: "e2", createdBy: "Asha@school.in", amount: 50 },
    { id: "e3", createdBy: "ravi@school.in" },
    { id: "e4", createdBy: "asha@school.in", createdByStaffId: "asha@school.in" }, // already set
    { id: "e5", createdBy: "stranger@x.in" },
    { id: "e6", createdBy: "dup@school.in" },
    { id: "e7" },
    { id: "e8", createdBy: "teacher_t1" },
  ];
  const plan = backfillPlan(expenses, staffById);
  assert.deepStrictEqual(plan.writes, [
    { id: "e1", createdBy: "asha@school.in", createdByStaffId: "asha@school.in" },
    { id: "e2", createdBy: "Asha@school.in", createdByStaffId: "asha@school.in" },
    { id: "e3", createdBy: "ravi@school.in", createdByStaffId: "s_gen1" },
    { id: "e8", createdBy: "teacher_t1", createdByStaffId: "t1" },
  ]);
  assert.deepStrictEqual(plan.skipped, [
    { id: "e5", createdBy: "stranger@x.in", reason: "unresolved", candidates: [] },
    { id: "e6", createdBy: "dup@school.in", reason: "ambiguous", candidates: ["dup@school.in", "s_dup2"] },
    { id: "e7", createdBy: "", reason: "noEnterer", candidates: [] },
  ]);
  assert.equal(plan.alreadySet, 1);
  // Only ever the one field: writes carry nothing else to store.
  plan.writes.forEach((w) => assert.deepStrictEqual(Object.keys(w).sort(), ["createdBy", "createdByStaffId", "id"]));
});
