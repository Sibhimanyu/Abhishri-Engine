// node --test src/arattai/notify.test.js
// Notifications back to someone whose approval identity is a uid (an Arattai teacher has no email).
// Their one number is the staff record's; the account's own phone copy is never used.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const docs = {
  "allowed_users/teacher_Ab12": { role: "teacher", name: "Lakshmi", displayName: "Lakshmi", staffId: "Ab12", phone: "919000000000" },
  "staff/Ab12": { name: "Lakshmi", phone: "+919876543210", arattaiSignIn: true },
  "allowed_users/teacher_NoPhone": { role: "teacher", name: "Meena", staffId: "S2" },
  "allowed_users/meena@x.in": { displayName: "Meena K", phone: "" },
  "staff/S2": { name: "Meena", phone: "98765 11111" },
};
const admin = require("firebase-admin");
Object.defineProperty(admin, "firestore", {
  value: () => ({
    collection: (c) => ({
      doc: (id) => ({ get: async () => ({ exists: !!docs[`${c}/${id}`], data: () => docs[`${c}/${id}`] }) }),
      where: () => ({ limit: () => ({ get: async () => ({ empty: true, docs: [] }) }) }),
    }),
  }),
  configurable: true,
});

const { resolvePhone, recipientsFor } = require(path.join(__dirname, "notify.js"));
const { displayNameOf } = require(path.join(__dirname, "..", "notify", "triggers.js"));
const cfg = {};

test("a teacher uid resolves its phone from the staff record, not the account's copy", async () => {
  const r = await resolvePhone(cfg, "teacher_Ab12");
  assert.strictEqual(r.phone, "919876543210");
  assert.strictEqual(r.staffName, "Lakshmi");
});

test("a teacher uid linked by staffId gets that record's phone", async () => {
  const r = await resolvePhone(cfg, "teacher_NoPhone");
  assert.strictEqual(r.phone, "919876511111");
});

test("uids keep their capitals when recipients are worked out", async () => {
  const { people } = await recipientsFor(cfg, { users: ["teacher_Ab12"] });
  assert.deepStrictEqual(people, [{ email: "teacher_Ab12", phone: "919876543210" }]);
});

test("names: a uid gives the teacher's name, an email its display name", async () => {
  assert.strictEqual(await displayNameOf("teacher_Ab12"), "Lakshmi");
  assert.strictEqual(await displayNameOf("Meena@x.in"), "Meena K");
  assert.strictEqual(await displayNameOf("teacher_Gone"), "A teacher");
});

test("an account with no staff record has no number", async () => {
  const r = await resolvePhone(cfg, "meena@x.in");
  assert.deepStrictEqual(r, { phone: null, source: null, staffName: "", staffId: null });
  assert.strictEqual(await displayNameOf(""), "Someone");
});
