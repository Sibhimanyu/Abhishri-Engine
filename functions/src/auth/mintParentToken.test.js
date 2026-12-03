// node --test src/auth/mintParentToken.test.js
const test = require("node:test");
const assert = require("node:assert");

test("mintParentToken makes the arattai_<digits> user and a token the parent portal accepts", async () => {
  const calls = { created: [], claims: null, uid: null };
  const fakeAuth = {
    getUser: async () => { const e = new Error("nope"); e.code = "auth/user-not-found"; throw e; },
    createUser: async (u) => calls.created.push(u),
    createCustomToken: async (uid, claims) => { calls.uid = uid; calls.claims = claims; return "tok"; },
  };
  const { mintParentToken } = require("./teacherSignIn");
  const { callerPhone } = require("../students/portal");
  assert.equal(await mintParentToken("+919876543210", "Asha", { source: "web" }, fakeAuth), "tok");
  assert.equal(calls.uid, "arattai_919876543210");
  assert.deepStrictEqual(calls.created, [{ uid: "arattai_919876543210", displayName: "Asha" }]);
  assert.deepStrictEqual(calls.claims, { portalPhone: "+919876543210", via: "arattai", source: "web" });
  // The same claims getParentPortal / getParentAttendance check.
  assert.equal(callerPhone({ token: { ...calls.claims, firebase: { sign_in_provider: "custom" } } }), "+919876543210");
});
