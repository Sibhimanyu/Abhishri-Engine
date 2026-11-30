// node --test src/notify/dispatch.test.js
// notifyStaff while staff notifications are switched off: it still leaves a log entry.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const added = [];
const admin = require("firebase-admin");
Object.defineProperty(admin, "firestore", {
  value: () => ({ collection: (name) => ({ add: async (doc) => { added.push({ name, doc }); } }) }),
  configurable: true,
});

const { notifyStaff } = require(path.join(__dirname, "dispatch.js"));
const message = { event: "approval_requested", title: "Approval", text: "Meena asked for approval", links: [] };

test("off: writes a log entry marked as not sent", async () => {
  added.length = 0;
  const results = await notifyStaff({ kind: "approval requested", audience: { channel: true }, message, config: { enabled: false } });
  assert.strictEqual(results.arattai.status, "off");
  assert.strictEqual(added.length, 1);
  assert.strictEqual(added[0].name, "notification_log");
  assert.strictEqual(added[0].doc.results.arattai.status, "off");
  assert.match(added[0].doc.results.arattai.reason, /switched off/);
  assert.strictEqual(added[0].doc.kind, "approval requested");
});

test("off but forced (the test send): not logged as off", async () => {
  added.length = 0;
  const results = await notifyStaff({ kind: "test", audience: { users: [] }, message, force: true, config: { enabled: false, staffTemplates: {}, provider: { mode: "sandbox" } } });
  assert.notStrictEqual(results.arattai.status, "off");
  assert.ok(added.every((a) => a.doc.results.arattai.status !== "off"));
});

test("a failing log write doesn't throw", async () => {
  Object.defineProperty(admin, "firestore", { value: () => ({ collection: () => ({ add: () => Promise.reject(new Error("nope")) }) }), configurable: true });
  const results = await notifyStaff({ kind: "x", audience: { channel: true }, message, config: { enabled: false } });
  assert.strictEqual(results.arattai.status, "off");
});
