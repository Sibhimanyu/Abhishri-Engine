// node --test src/shared/access.test.js
// resolveAccess: what a signed-in caller may do. Permissions come from exactly two places,
// the role's permission_groups document and direct grants on the user's own record.
// There are no built-in defaults: a role without a group document gets nothing.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const docs = {
  "allowed_users/admin@x.in": {email: "admin@x.in", isAdmin: true},
  "allowed_users/pro@x.in": {email: "pro@x.in", role: "pro"},
  "allowed_users/orphan@x.in": {email: "orphan@x.in", role: "librarian"},
  "allowed_users/granted@x.in": {email: "granted@x.in", role: "librarian", permissions: {attendance: {view: true}}},
  "permission_groups/pro": {permissions: {fees_accounting: {trans_add: true}, student_directory: {view: true}}},
};
const admin = require("firebase-admin");
Object.defineProperty(admin, "firestore", {
  value: () => ({
    collection: (c) => ({
      doc: (id) => ({get: async () => ({exists: !!docs[`${c}/${id}`], data: () => docs[`${c}/${id}`]})}),
    }),
  }),
  configurable: true,
});

const {resolveAccess} = require(path.join(__dirname, "access.js"));
const authFor = (email) => ({uid: `uid-${email}`, token: {email, email_verified: true, firebase: {sign_in_provider: "password"}}});

test("an admin can do everything, with or without a group document", async () => {
  const a = await resolveAccess(authFor("admin@x.in"));
  assert.strictEqual(a.isAdmin, true);
  assert.strictEqual(a.can("fees_accounting", "trans_delete"), true);
});

test("a role's permissions come from its permission_groups document", async () => {
  const a = await resolveAccess(authFor("pro@x.in"));
  assert.strictEqual(a.can("fees_accounting", "trans_add"), true);
  assert.strictEqual(a.can("student_directory", "view"), true);
  assert.strictEqual(a.can("fees_accounting", "trans_void"), false);
});

test("a user whose role has no permission_groups document gets nothing", async () => {
  const a = await resolveAccess(authFor("orphan@x.in"));
  assert.strictEqual(a.isAdmin, false);
  for (const [m, act] of [["student_directory", "view"], ["attendance", "view"], ["fees_accounting", "exp_own"], ["staff_directory", "view"]]) {
    assert.strictEqual(a.can(m, act), false, `${m}.${act}`);
  }
});

test("direct grants on the user's record still apply when the group is missing", async () => {
  const a = await resolveAccess(authFor("granted@x.in"));
  assert.strictEqual(a.can("attendance", "view"), true);
  assert.strictEqual(a.can("attendance", "mark"), false);
});

test("no staff record means no access at all", async () => {
  assert.strictEqual(await resolveAccess(authFor("nobody@x.in")), null);
});
