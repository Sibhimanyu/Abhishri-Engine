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
  "allowed_users/teacher_Gen1": {role: "teacher", staffId: "Gen1"},
  "permission_groups/teacher": {permissions: {}},
  "staff/admin@x.in": {name: "Admin", email: "admin@x.in"},
  "staff/Gen1": {name: "Lakshmi", phone: "9800000001", arattaiSignIn: true},
  "staff/Gen2": {name: "Sathya", email: "pro@x.in"},
};
const inCollection = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${c}/`));
const admin = require("firebase-admin");
Object.defineProperty(admin, "firestore", {
  value: () => ({
    collection: (c) => ({
      doc: (id) => ({get: async () => ({exists: !!docs[`${c}/${id}`], data: () => docs[`${c}/${id}`]})}),
      where: (field, op, value) => ({limit: () => ({get: async () => ({
        docs: inCollection(c).filter(([, v]) => v[field] === value).map(([k, v]) => ({id: k.split("/")[1], data: () => v})),
      })})}),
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

test("the caller's staffId: by the record keyed by email, by the email field, by the code account", async () => {
  assert.strictEqual((await resolveAccess(authFor("admin@x.in"))).staffId, "admin@x.in");
  assert.strictEqual((await resolveAccess(authFor("pro@x.in"))).staffId, "Gen2");
  assert.strictEqual((await resolveAccess({uid: "teacher_Gen1", token: {firebase: {sign_in_provider: "custom"}, via: "arattai-teacher"}})).staffId, "Gen1");
  assert.strictEqual((await resolveAccess(authFor("orphan@x.in"))).staffId, null);
});
