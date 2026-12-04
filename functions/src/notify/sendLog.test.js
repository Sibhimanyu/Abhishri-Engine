// node --test src/notify/sendLog.test.js
const test = require("node:test");
const assert = require("node:assert");
const admin = require("firebase-admin");

const added = [];
Object.defineProperty(admin, "firestore", {
  value: () => ({ collection: (name) => ({ add: async (doc) => { added.push({ name, doc }); } }) }),
  configurable: true,
});
const { maskPhone, preview, buildEntry, broadcastEntry, withSendLog } = require("./sendLog");

test("maskPhone keeps the country code, two digits and the last three", () => {
  assert.strictEqual(maskPhone("919876543210"), "+91 98••• ••210");
  assert.strictEqual(maskPhone("+91 98765 43210"), "+91 98••• ••210");
  assert.strictEqual(maskPhone("9876543210"), "98••• ••210");
});

test("preview is one line, at most 80 characters", () => {
  const p = preview(`hello\n${"x".repeat(200)}`);
  assert.ok(p.length <= 80 && !p.includes("\n") && p.endsWith("…"));
});

test("entry shape: dispatch's fields plus channel and source", () => {
  const e = buildEntry({ channel: "arattai", source: "staff notification", kind: "access request", title: "T", text: "x", audience: "admins", result: { status: "sent" } });
  assert.deepStrictEqual(Object.keys(e).sort(), ["audience", "channel", "kind", "results", "source", "text", "title"]);
  assert.strictEqual(e.results.arattai.status, "sent");
});

test("sign-in code: masked number, fixed title, never the code", async () => {
  added.length = 0;
  const p = withSendLog({ mode: "live", sendNotification: async () => ({ messageId: "m" }) });
  await p.sendNotification({ to: { phone: "919876543210" }, message: { values: { code: "123456" } }, logAs: { source: "sign-in code" } });
  assert.strictEqual(added.length, 1);
  const d = added[0].doc;
  assert.strictEqual(d.title, "Sign-in code");
  assert.strictEqual(d.audience, "+91 98••• ••210");
  assert.strictEqual(d.source, "sign-in code");
  assert.ok(!JSON.stringify(d).includes("123456"));
});

test("logAs:false skips; a failed send is logged and still throws", async () => {
  added.length = 0;
  const p = withSendLog({ mode: "sandbox", sendText: async () => { throw new Error("boom"); }, sendNotification: async () => ({}) });
  await p.sendNotification({ to: { phone: "1" }, logAs: false });
  assert.strictEqual(added.length, 0);
  await assert.rejects(p.sendText({ to: "919876543210", text: "hi there" }), /boom/);
  assert.strictEqual(added[0].doc.results.arattai.status, "failed");
  assert.strictEqual(added[0].doc.source, "inbox reply");
  assert.strictEqual(added[0].doc.audience, "+919876543210");
});

test("broadcast is one entry with counts across batches", () => {
  const a = { phone: "919000000001" }, b = { phone: "919000000002" }, c = { phone: "919000000003" };
  const first = broadcastEntry({}, { title: "Holiday", mode: "live", recipients: [a, b], errors: new Map([[b.phone, "bad number"]]) });
  assert.strictEqual(first.recipients, 2);
  assert.strictEqual(first.results.arattai.status, "partial");
  const second = broadcastEntry(first, { title: "Holiday", mode: "live", recipients: [c], errors: new Map() });
  assert.deepStrictEqual([second.recipients, second.sentCount, second.failedCount], [3, 2, 1]);
  assert.strictEqual(second.audience, "3 recipients");
  assert.strictEqual(second.results.arattai.failed.length, 1);
  assert.match(second.results.arattai.failed[0].to, /•/);
});

test("a failing write never throws", async () => {
  Object.defineProperty(admin, "firestore", { value: () => { throw new Error("down"); }, configurable: true });
  const p = withSendLog({ mode: "live", sendText: async () => ({ messageId: "m" }) });
  assert.deepStrictEqual(await p.sendText({ to: "1", text: "x" }), { messageId: "m" });
});
