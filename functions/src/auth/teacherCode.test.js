// node --test src/auth/teacherCode.test.js
const test = require("node:test");
const assert = require("node:assert");
const { createTeacherSignIn } = require("./teacherCode");

const PHONE = "919876543210";
const MIN = 60 * 1000;

/** In-memory stand-ins for the Firestore store, clock, random source and Arattai sender. */
function setup({ staff = [], roles = {}, accounts = {}, children = 0 } = {}) {
  const state = { now: 1_000_000_000_000, codes: {}, accounts: { ...accounts }, sent: [], slept: [], nextCode: "123456", failSend: false, logs: [] };
  const deps = {
    store: {
      findStaffByPhone: async (phone) => staff.find((s) => s.phone === phone) || null,
      roleForEmail: async (email) => roles[email] || null,
      getCode: async (key) => state.codes[key] || null,
      setCode: async (key, rec) => { state.codes[key] = structuredClone(rec); },
      deleteCode: async (key) => { delete state.codes[key]; },
      takeAttempt: async (key, max) => {
        const rec = state.codes[key];
        if (!rec || rec.attempts >= max) return null;
        const before = structuredClone(rec);
        rec.attempts += 1;
        return before;
      },
      childCountForPhone: async () => children,
      getAccount: async (uid) => state.accounts[uid] || null,
      upsertAccount: async (uid, data) => { state.accounts[uid] = { ...(state.accounts[uid] || {}), ...data }; },
    },
    clock: { now: () => state.now, sleep: async (ms) => { state.slept.push(ms); state.now += ms; } },
    random: { code: () => state.nextCode, salt: () => "salt1" },
    sender: { send: async ({ phone, code }) => { state.now += state.sendTakes || 0; if (state.failSend) throw new Error("template not approved"); state.sent.push({ phone, code }); } },
    log: (...a) => state.logs.push(a),
  };
  return { state, auth: createTeacherSignIn(deps) };
}

const TEACHER = { id: "t1", name: "Lakshmi", phone: PHONE, email: "", arattaiSignIn: true };
const GENERIC = { ok: true };

test("an allowed teacher's number gets a code on Arattai; only a hash is stored", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  assert.deepStrictEqual(await auth.requestCode("98765 43210"), GENERIC);
  assert.deepStrictEqual(state.sent, [{ phone: PHONE, code: "123456" }]);
  const stored = JSON.stringify(Object.values(state.codes));
  assert.ok(!stored.includes("123456"));
});

test("unknown, switched-off, admin and pro numbers get the same answer and no code", async () => {
  const cases = [
    ["unknown number", setup({ staff: [] })],
    ["switched off", setup({ staff: [{ ...TEACHER, arattaiSignIn: false }] })],
    ["no flag", setup({ staff: [{ ...TEACHER, arattaiSignIn: undefined }] })],
    ["marked as left", setup({ staff: [{ ...TEACHER, status: "left" }] })],
    ["admin", setup({ staff: [{ ...TEACHER, email: "a@x.in" }], roles: { "a@x.in": { role: "admin" } } })],
    ["super admin flag", setup({ staff: [{ ...TEACHER, email: "a@x.in" }], roles: { "a@x.in": { role: "teacher", isAdmin: true } } })],
    ["pro", setup({ staff: [{ ...TEACHER, email: "p@x.in" }], roles: { "p@x.in": { role: "pro" } } })],
  ];
  for (const [name, { state, auth }] of cases) {
    assert.deepStrictEqual(await auth.requestCode(PHONE), GENERIC, name);
    assert.deepStrictEqual(state.sent, [], name);
    assert.deepStrictEqual(state.codes, {}, name);
  }
});

test("a failed send (template not approved yet) still answers generically", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  state.failSend = true;
  assert.deepStrictEqual(await auth.requestCode(PHONE), GENERIC);
  assert.ok(state.logs.length > 0);
});

test("a second code within 30 seconds is not sent; after 30 seconds it is", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  await auth.requestCode(PHONE);
  state.now += 10_000;
  assert.deepStrictEqual(await auth.requestCode(PHONE), GENERIC);
  assert.strictEqual(state.sent.length, 1);
  state.now += 21_000;
  await auth.requestCode(PHONE);
  assert.strictEqual(state.sent.length, 2);
});

test("at most 3 codes an hour per number, then fine again", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  for (let i = 0; i < 5; i++) {
    await auth.requestCode(PHONE);
    state.now += 40_000;
  }
  assert.strictEqual(state.sent.length, 3);
  state.now += 61 * MIN;
  await auth.requestCode(PHONE);
  assert.strictEqual(state.sent.length, 4);
});

// ---- verify ----

const verifyWith = async (setupOpts = { staff: [TEACHER] }) => {
  const ctx = setup(setupOpts);
  await ctx.auth.requestCode(PHONE);
  return ctx;
};

test("the right code signs the teacher in as their own account, with no phone-session claim", async () => {
  const { state, auth } = await verifyWith();
  const r = await auth.verifyCode(PHONE, "123456");
  assert.deepStrictEqual(r, { ok: true, uid: "teacher_t1", name: "Lakshmi", claims: { via: "arattai-teacher", staffId: "t1" } });
  assert.ok(!("portalPhone" in r.claims));
  assert.strictEqual(state.accounts.teacher_t1.role, "teacher");
  assert.strictEqual(state.accounts.teacher_t1.staffId, "t1");
  assert.strictEqual(state.accounts.teacher_t1.via, "arattai");
});

test("a code works once", async () => {
  const { auth } = await verifyWith();
  assert.strictEqual((await auth.verifyCode(PHONE, "123456")).ok, true);
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("a wrong code, an unknown number and no code at all all look the same", async () => {
  const { auth } = await verifyWith();
  const wrong = await auth.verifyCode(PHONE, "000000");
  assert.deepStrictEqual(wrong, { ok: false, reason: "invalid" });
  assert.deepStrictEqual(await auth.verifyCode("919000000000", "123456"), wrong);
  assert.deepStrictEqual(await auth.verifyCode(PHONE, ""), wrong);
});

test("5 wrong guesses kill the code, even for the right one afterwards", async () => {
  const { auth } = await verifyWith();
  for (let i = 0; i < 5; i++) assert.strictEqual((await auth.verifyCode(PHONE, "00000" + i)).ok, false);
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("a code expires after 10 minutes", async () => {
  const { state, auth } = await verifyWith();
  state.now += 10 * MIN + 1;
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("a code still works just inside 10 minutes", async () => {
  const { state, auth } = await verifyWith();
  // The request itself took 1.5s of the 10 minutes (the code is dated when it was made).
  state.now += 10 * MIN - 1500 - 1;
  assert.strictEqual((await auth.verifyCode(PHONE, "123456")).ok, true);
});

test("turning sign-in off after the code was sent blocks it", async () => {
  const staff = [{ ...TEACHER }];
  const { auth } = await verifyWith({ staff });
  staff[0].arattaiSignIn = false;
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("a staff member who became admin after the code was sent is refused", async () => {
  const staff = [{ ...TEACHER }];
  const roles = {};
  const { auth } = await verifyWith({ staff, roles });
  staff[0].email = "a@x.in";
  roles["a@x.in"] = { role: "admin" };
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("a disabled or revoked account is refused, and the admin's flag is kept", async () => {
  for (const flag of [{ disabled: true }, { revoked: true }]) {
    const { state, auth } = await verifyWith({ staff: [TEACHER], accounts: { teacher_t1: { role: "teacher", ...flag } } });
    assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "disabled" });
    assert.deepStrictEqual(state.accounts.teacher_t1, { role: "teacher", ...flag });
  }
});

test("an existing account that isn't a teacher is never signed in this way", async () => {
  const { auth } = await verifyWith({ staff: [TEACHER], accounts: { teacher_t1: { role: "admin" } } });
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
});

test("every request takes at least 1.5 seconds, so a real send can't be told from no send", async () => {
  const eligible = setup({ staff: [TEACHER] });
  eligible.state.sendTakes = 400;
  const t0 = eligible.state.now;
  await eligible.auth.requestCode(PHONE);
  assert.strictEqual(eligible.state.now - t0, 1500);

  const unknown = setup({ staff: [] });
  const u0 = unknown.state.now;
  await unknown.auth.requestCode(PHONE);
  assert.strictEqual(unknown.state.now - u0, 1500);
});

test("a slow send isn't padded further", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  state.sendTakes = 2500;
  const t0 = state.now;
  await auth.requestCode(PHONE);
  assert.strictEqual(state.now - t0, 2500);
});

test("when a teacher's number changes, a code sent to the old number stops working and the new one signs in", async () => {
  const teacher = { ...TEACHER };
  const { state, auth } = setup({ staff: [teacher] });
  await auth.requestCode(PHONE);
  teacher.phone = "919123456789"; // admin edits the staff record
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: false, reason: "invalid" });
  state.now += MIN;
  await auth.requestCode("+91 91234 56789");
  const ok = await auth.verifyCode("9123456789", "123456");
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.uid, "teacher_t1");
});

test("the account's role follows staff.appRole: staff when set, teacher otherwise, and an existing account is brought along", async () => {
  const a = await verifyWith({ staff: [{ ...TEACHER, appRole: "staff" }] });
  assert.strictEqual((await a.auth.verifyCode(PHONE, "123456")).ok, true);
  assert.strictEqual(a.state.accounts.teacher_t1.role, "staff");
  const t = await verifyWith({ staff: [{ ...TEACHER, appRole: "teacher" }] });
  await t.auth.verifyCode(PHONE, "123456");
  assert.strictEqual(t.state.accounts.teacher_t1.role, "teacher");
  // The staff record's role is the person's role: admin and front office sign in with email only.
  for (const appRole of ["admin", "pro"]) {
    const b = await verifyWith({ staff: [{ ...TEACHER, appRole }] });
    assert.strictEqual((await b.auth.verifyCode(PHONE, "123456")).ok, false);
    assert.strictEqual(b.state.accounts.teacher_t1, undefined);
  }
  const c = await verifyWith({ staff: [{ ...TEACHER, appRole: "staff" }], accounts: { teacher_t1: { role: "teacher" } } });
  await c.auth.verifyCode(PHONE, "123456");
  assert.strictEqual(c.state.accounts.teacher_t1.role, "staff");
});

test("admit (Arattai mini app): a proven number gets the account and the source claim, with the same checks as a code", async () => {
  const { state, auth } = setup({ staff: [TEACHER] });
  const r = await auth.admit(PHONE, { source: "miniapp" });
  assert.deepStrictEqual(r, { ok: true, uid: "teacher_t1", name: "Lakshmi", claims: { via: "arattai-teacher", staffId: "t1", source: "miniapp" } });
  assert.equal(state.accounts.teacher_t1.role, "teacher");
  assert.equal(state.accounts.teacher_t1.via, "arattai");
});

test("admit refuses switched-off, left, admin, pro and disabled-account numbers", async () => {
  assert.equal((await setup({ staff: [{ ...TEACHER, arattaiSignIn: false }] }).auth.admit(PHONE)).reason, "invalid");
  assert.equal((await setup({ staff: [{ ...TEACHER, status: "left" }] }).auth.admit(PHONE)).reason, "invalid");
  assert.equal((await setup({ staff: [] }).auth.admit(PHONE)).reason, "invalid");
  for (const access of [{ role: "admin" }, { isAdmin: true }, { role: "pro" }]) {
    const { auth } = setup({ staff: [{ ...TEACHER, email: "a@x.in" }], roles: { "a@x.in": access } });
    assert.equal((await auth.admit(PHONE)).reason, "invalid");
  }
  assert.equal((await setup({ staff: [TEACHER], accounts: { teacher_t1: { role: "teacher", disabled: true } } }).auth.admit(PHONE)).reason, "disabled");
  assert.equal((await setup({ staff: [TEACHER], accounts: { teacher_t1: { role: "admin" } } }).auth.admit(PHONE)).reason, "invalid");
});

test("whoIsThis: staff, parent, both (staff wins), switched off, neither", async () => {
  const staff = await setup({ staff: [TEACHER] }).auth.whoIsThis(PHONE, { source: "miniapp" });
  assert.equal(staff.kind, "staff");
  assert.equal(staff.staff.claims.source, "miniapp");
  assert.deepStrictEqual(await setup({ children: 2 }).auth.whoIsThis(PHONE), { kind: "parent", childCount: 2 });
  assert.equal((await setup({ staff: [TEACHER], children: 1 }).auth.whoIsThis(PHONE)).kind, "staff");
  assert.deepStrictEqual(await setup({ staff: [TEACHER], accounts: { teacher_t1: { role: "teacher", disabled: true } } }).auth.whoIsThis(PHONE), { kind: "disabled" });
  assert.deepStrictEqual(await setup({}).auth.whoIsThis(PHONE), { kind: "none" });
});

test("a parent's number gets a code and, with the right code, a parent result; unknown numbers still get none", async () => {
  const { state, auth } = setup({ children: 1 });
  assert.deepStrictEqual(await auth.requestCode("98765 43210"), GENERIC);
  assert.deepStrictEqual(state.sent, [{ phone: PHONE, code: "123456" }]);
  assert.deepStrictEqual(await auth.verifyCode(PHONE, "123456"), { ok: true, parent: true, phone: PHONE });
  const none = setup({});
  await none.auth.requestCode(PHONE);
  assert.deepStrictEqual(none.state.sent, []);
});

test("a number that is both staff and parent signs in as staff", async () => {
  const { auth } = setup({ staff: [TEACHER], children: 1 });
  await auth.requestCode(PHONE);
  const r = await auth.verifyCode(PHONE, "123456");
  assert.equal(r.ok, true);
  assert.equal(r.uid, "teacher_t1");
});
