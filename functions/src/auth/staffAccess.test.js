// node --test src/auth/staffAccess.test.js
const test = require("node:test");
const assert = require("node:assert");
const {planAccessRemoval, removalReason, isLeft, canSignInWithArattai} = require("./staffAccess");

const ID = "lakshmi@x.in";
const UID = `teacher_${ID}`;
const TEACHER = {name: "Lakshmi", email: "Lakshmi@X.in", phone: "+919876543210", arattaiSignIn: true};
const OWN = {id: "lakshmi@x.in", data: {role: "teacher"}};

const plan = (before, after, access = {}) => planAccessRemoval({staffId: ID, before, after, teacherAccount: null, ownAccess: null, ...access});
const types = (actions) => actions.map((a) => a.type);

test("missing status is active; only 'left' counts as left", () => {
  assert.strictEqual(isLeft({}), false);
  assert.strictEqual(isLeft(null), false);
  assert.strictEqual(isLeft({status: "active"}), false);
  assert.strictEqual(isLeft({status: "left"}), true);
});

test("Arattai sign-in needs the tick and someone who hasn't left", () => {
  assert.strictEqual(canSignInWithArattai(TEACHER), true);
  assert.strictEqual(canSignInWithArattai({...TEACHER, arattaiSignIn: false}), false);
  assert.strictEqual(canSignInWithArattai({...TEACHER, status: "left"}), false);
  assert.strictEqual(canSignInWithArattai(null), false);
});

test("turning sign-in off removes the teacher account, ends sessions and disables the user", () => {
  const actions = plan(TEACHER, {...TEACHER, arattaiSignIn: false}, {teacherAccount: {role: "teacher"}, ownAccess: OWN});
  assert.deepStrictEqual(actions, [
    {type: "deleteAccess", id: UID, reason: "signInOff"},
    {type: "revokeSessions", uid: UID, reason: "signInOff"},
    {type: "disableUser", uid: UID, reason: "signInOff"},
  ]);
});

test("the flag disappearing counts as turned off too", () => {
  const {arattaiSignIn, ...noFlag} = TEACHER;
  assert.strictEqual(arattaiSignIn, true);
  assert.deepStrictEqual(types(plan(TEACHER, noFlag)), ["revokeSessions", "disableUser"]);
});

test("no access doc left to delete: still ends sessions and disables (idempotent)", () => {
  assert.deepStrictEqual(types(plan(TEACHER, {...TEACHER, arattaiSignIn: false})), ["revokeSessions", "disableUser"]);
});

test("marked as left: teacher sign-in removed and their own email access removed", () => {
  const actions = plan(TEACHER, {...TEACHER, status: "left"}, {teacherAccount: {role: "teacher"}, ownAccess: OWN});
  assert.deepStrictEqual(actions, [
    {type: "deleteAccess", id: UID, reason: "left"},
    {type: "revokeSessions", uid: UID, reason: "left"},
    {type: "disableUser", uid: UID, reason: "left"},
    {type: "deleteAccess", id: "lakshmi@x.in", reason: "left"},
  ]);
});

test("marked as left without Arattai sign-in still closes the teacher uid and the email access", () => {
  const before = {...TEACHER, arattaiSignIn: false};
  assert.deepStrictEqual(types(plan(before, {...before, status: "left"}, {ownAccess: OWN})), ["revokeSessions", "disableUser", "deleteAccess"]);
});

test("an admin marked as left keeps their email access (logged, skipped)", () => {
  for (const data of [{isAdmin: true, role: "teacher"}, {role: "admin"}]) {
    const actions = plan(TEACHER, {...TEACHER, status: "left"}, {ownAccess: {id: "lakshmi@x.in", data}});
    assert.deepStrictEqual(actions.at(-1), {type: "skipAdmin", id: "lakshmi@x.in", reason: "left"});
    assert.ok(!actions.some((a) => a.type === "deleteAccess" && a.id === "lakshmi@x.in"));
  }
});

test("left with no email access doc: nothing to remove there", () => {
  assert.deepStrictEqual(types(plan(TEACHER, {...TEACHER, status: "left"})), ["revokeSessions", "disableUser"]);
});

test("record deleted: teacher sign-in removed; email access is not touched", () => {
  const actions = plan(TEACHER, null, {teacherAccount: {role: "teacher"}, ownAccess: OWN});
  assert.deepStrictEqual(actions, [
    {type: "deleteAccess", id: UID, reason: "deleted"},
    {type: "revokeSessions", uid: UID, reason: "deleted"},
    {type: "disableUser", uid: UID, reason: "deleted"},
  ]);
});

test("unchanged or unrelated edits do nothing", () => {
  assert.deepStrictEqual(plan(TEACHER, {...TEACHER, name: "Lakshmi R"}, {teacherAccount: {role: "teacher"}, ownAccess: OWN}), []);
  assert.deepStrictEqual(plan({...TEACHER, arattaiSignIn: false}, {...TEACHER, arattaiSignIn: false, phone: "+919000000000"}), []);
  assert.deepStrictEqual(plan(null, TEACHER), []); // created
  assert.deepStrictEqual(plan(null, null), []);
  assert.deepStrictEqual(plan(TEACHER, {...TEACHER, arattaiSignIn: true}), []); // turned on stays on
});

test("already left: later edits (and marking as returned) do nothing", () => {
  const left = {...TEACHER, arattaiSignIn: false, status: "left"};
  assert.deepStrictEqual(plan(left, {...left, name: "L"}, {ownAccess: OWN}), []);
  assert.deepStrictEqual(plan(left, {...left, status: null}, {ownAccess: OWN}), []);
});

test("removalReason: left wins over sign-in off in the same write", () => {
  assert.strictEqual(removalReason(TEACHER, {...TEACHER, arattaiSignIn: false, status: "left"}), "left");
  assert.strictEqual(removalReason(TEACHER, {...TEACHER, arattaiSignIn: false}), "signInOff");
  assert.strictEqual(removalReason(TEACHER, null), "deleted");
  assert.strictEqual(removalReason(TEACHER, TEACHER), null);
});

test("an appRole change moves an existing Arattai account to the new role", async () => {
  const {planRoleSync} = require("./staffAccess");
  const {arattaiRoleFor} = await import("../shared/signInRules.mjs");
  const sync = (after, role) => planRoleSync({staffId: ID, after, teacherAccount: role ? {role} : null, arattaiRoleFor});
  assert.deepStrictEqual(sync({...TEACHER, appRole: "staff"}, "teacher"), [{type: "setRole", id: UID, role: "staff"}]);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "teacher"}, "staff"), [{type: "setRole", id: UID, role: "teacher"}]);
  assert.deepStrictEqual(sync({...TEACHER}, "staff"), [{type: "setRole", id: UID, role: "teacher"}]);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "staff"}, "staff"), []);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "staff"}, null), []);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "staff"}, "admin"), []);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "staff", arattaiSignIn: false}, "teacher"), []);
  assert.deepStrictEqual(sync({...TEACHER, appRole: "admin"}, "teacher"), []);
});
