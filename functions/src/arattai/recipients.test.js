// node --test src/arattai/recipients.test.js
// The list behind Settings > Staff phone numbers: every app user and every staff member,
// with the number the server would use, where it comes from, and whether a staff record exists.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const docs = {
  "allowed_users/vineetha@x.in": { email: "vineetha@x.in", isAdmin: true, displayName: "Vineetha" },
  "allowed_users/sathya@x.in": { email: "sathya@x.in", role: "admin" },
  "allowed_users/lakshmi@x.in": { email: "lakshmi@x.in", role: "teacher" },
  "allowed_users/meena@x.in": { email: "meena@x.in", displayName: "Meena", phone: "98765 22222" },
  "allowed_users/teacher_S3": { role: "teacher", staffId: "S3", name: "Kala" },
  "staff/S1": { name: "Lakshmi R", email: "lakshmi@x.in", phone: "9800000004" },
  "staff/S2": { name: "Ravi" },
  "staff/S3": { name: "Kala", phone: "9800000007" },
  "staff/S4": { name: "Uma", email: "uma@x.in", phone: "9800000008" },
};
const admin = require("firebase-admin");
const snap = (entries) => ({ empty: entries.length === 0, docs: entries.map(([k, v]) => ({ id: k.split("/")[1], data: () => v })) });
const inCollection = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${c}/`));
Object.defineProperty(admin, "firestore", {
  value: () => ({
    collection: (c) => ({
      get: async () => snap(inCollection(c)),
      doc: (id) => ({ get: async () => ({ exists: !!docs[`${c}/${id}`], data: () => docs[`${c}/${id}`] }) }),
      where: (field, op, value) => ({ limit: () => ({ get: async () => snap(inCollection(c).filter(([, v]) => v[field] === value)) }) }),
    }),
  }),
  configurable: true,
});

const { listRecipients } = require(path.join(__dirname, "notify.js"));
const byKey = (rows) => Object.fromEntries(rows.map((r) => [r.staffId || r.email, r]));

test("an app user with a staff record carries its id and the number from it", async () => {
  const rows = byKey(await listRecipients({ phoneMap: {} }));
  assert.strictEqual(rows.S1.email, "lakshmi@x.in");
  assert.strictEqual(rows.S1.phone, "919800000004");
  assert.strictEqual(rows.S1.phoneSource, "staff record");
});

test("an app user with no staff record has no staffId; the account phone is its source", async () => {
  const rows = byKey(await listRecipients({ phoneMap: {} }));
  assert.strictEqual(rows["meena@x.in"].staffId, null);
  assert.strictEqual(rows["meena@x.in"].phoneSource, "user account");
  assert.strictEqual(rows["sathya@x.in"].phone, null);
});

test("staff without an app account are listed too, once each", async () => {
  const all = await listRecipients({ phoneMap: {} });
  const rows = byKey(all);
  assert.strictEqual(rows.S2.name, "Ravi");
  assert.strictEqual(rows.S2.phone, null);
  assert.strictEqual(rows.S4.email, "uma@x.in");
  assert.strictEqual(rows.S3.phone, "919800000007"); // a teacher_<id> account does not duplicate it
  assert.strictEqual(all.filter((r) => r.staffId === "S3").length, 1);
});

test("an override wins on the server, and the row shows it so it can be moved", async () => {
  const rows = byKey(await listRecipients({ phoneMap: { "lakshmi@x.in": "919811111111" } }));
  assert.strictEqual(rows.S1.phone, "919811111111");
  assert.strictEqual(rows.S1.phoneSource, "override");
  assert.strictEqual(rows.S1.overridePhone, "919811111111");
  assert.strictEqual(byKey(await listRecipients({ phoneMap: {} })).S1.overridePhone, null);
});

test("admins come first", async () => {
  const rows = await listRecipients({ phoneMap: {} });
  assert.deepStrictEqual(rows.slice(0, 2).map((r) => r.isAdmin), [true, true]);
});
