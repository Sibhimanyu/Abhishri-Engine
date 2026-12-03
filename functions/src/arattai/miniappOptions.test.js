// node --test src/arattai/miniappOptions.test.js
const test = require("node:test");
const assert = require("node:assert");
const { miniAppOptions } = require("./miniappOptions");

const OK = { ok: true, uid: "teacher_t1", name: "L", claims: { via: "arattai-teacher", staffId: "t1", source: "miniapp" } };

test("a parent only", () => assert.deepStrictEqual(miniAppOptions({ childCount: 2, staff: { ok: false, reason: "invalid" } }), { options: ["parent"], staffDisabled: false }));
test("a teacher only", () => assert.deepStrictEqual(miniAppOptions({ childCount: 0, staff: OK }), { options: ["staff"], staffDisabled: false }));
test("both: the chooser", () => assert.deepStrictEqual(miniAppOptions({ childCount: 1, staff: OK }).options, ["staff", "parent"]));
test("neither", () => assert.deepStrictEqual(miniAppOptions({ childCount: 0, staff: null }), { options: [], staffDisabled: false }));
test("a switched-off teacher gets no staff option and the page can say so", () => {
  assert.deepStrictEqual(miniAppOptions({ childCount: 0, staff: { ok: false, reason: "disabled" } }), { options: [], staffDisabled: true });
  assert.deepStrictEqual(miniAppOptions({ childCount: 1, staff: { ok: false, reason: "disabled" } }).options, ["parent"]);
});
