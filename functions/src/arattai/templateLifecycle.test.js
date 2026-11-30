// node --test src/arattai/templateLifecycle.test.js
// The life of a staff template at Arattai: first submit, resubmit, and swapping in a new
// version once Arattai approves it (the old approved one keeps sending until then).
const test = require("node:test");
const assert = require("node:assert");
const { planSubmit, applyStatus, sendable, matchTemplate, DELETE, NOW } = require("./templateLifecycle");

const BASE = "abhishri_staff_birthdays";
const text = (body) => ({ title: "t", body });

test("first submit creates the live template at version 1 under the base name", () => {
  assert.deepStrictEqual(planSubmit(undefined, BASE), { target: "live", version: 1, name: BASE, deleteId: null, editId: null });
  assert.deepStrictEqual(planSubmit({}, BASE), { target: "live", version: 1, name: BASE, deleteId: null, editId: null });
});

test("a live template under review is deleted and created fresh (same name and version)", () => {
  const plan = planSubmit({ templateId: "7", status: "under_review", version: 3 }, BASE);
  assert.deepStrictEqual(plan, { target: "live", version: 3, name: `${BASE}_v3`, deleteId: "7", editId: null });
});

test("a live template that is rejected, draft or needs an update is edited in place", () => {
  for (const status of ["rejected", "draft", "update_required"]) {
    const plan = planSubmit({ templateId: "7", status }, BASE);
    assert.deepStrictEqual(plan, { target: "live", version: 1, name: BASE, deleteId: null, editId: "7" }, status);
  }
});

test("resubmitting an approved template creates the next version as pending", () => {
  const plan = planSubmit({ templateId: "7", status: "approved" }, BASE);
  assert.deepStrictEqual(plan, { target: "pending", version: 2, name: `${BASE}_v2`, deleteId: null, editId: null });
  assert.strictEqual(planSubmit({ templateId: "9", status: "approved", version: 4 }, BASE).name, `${BASE}_v5`);
});

test("a long base name is trimmed so the versioned name stays within 120 characters", () => {
  const plan = planSubmit({ templateId: "7", status: "approved", version: 9 }, "x".repeat(120));
  assert.strictEqual(plan.name.length, 120);
  assert.ok(plan.name.endsWith("_v10"));
});

test("resubmitting while a pending template exists replaces it, keeping its version", () => {
  const state = { templateId: "7", status: "approved", version: 1, pending: { templateId: "8", status: "under_review", version: 2 } };
  assert.deepStrictEqual(planSubmit(state, BASE), { target: "pending", version: 2, name: `${BASE}_v2`, deleteId: "8", editId: null });
});

test("pending approved: it becomes the live template and the old one is to be deleted", () => {
  const state = {
    templateId: "7", status: "approved", version: 1, submittedText: text("old"),
    pending: { templateId: "8", status: "under_review", version: 2, submittedText: text("new"), submittedAt: "T" },
  };
  const { update, oldIdToDelete } = applyStatus(state, "8", "approved");
  assert.strictEqual(oldIdToDelete, "7");
  assert.deepStrictEqual(update, {
    templateId: "8", status: "approved", version: 2, submittedText: text("new"), submittedAt: "T",
    approvedAt: NOW, rejectedReason: DELETE, pending: DELETE, lastError: null,
  });
});

test("pending rejected: only the pending part changes, the live template is untouched", () => {
  const state = { templateId: "7", status: "approved", version: 1, pending: { templateId: "8", status: "under_review", version: 2 } };
  const { update, oldIdToDelete } = applyStatus(state, "8", "rejected", "Too long");
  assert.strictEqual(oldIdToDelete, null);
  assert.deepStrictEqual(update, { pending: { status: "rejected", rejectedReason: "Too long" }, lastError: null });
  assert.deepStrictEqual(applyStatus(state, "8", "update_required").update.pending, { status: "update_required", rejectedReason: DELETE });
});

test("a status for the live template is applied as before", () => {
  const state = { templateId: "7", status: "under_review" };
  assert.deepStrictEqual(applyStatus(state, "7", "approved").update, { status: "approved", lastError: null, approvedAt: NOW, rejectedReason: DELETE });
  assert.deepStrictEqual(applyStatus(state, "7", "rejected", "No").update, { status: "rejected", lastError: null, rejectedReason: "No" });
  assert.strictEqual(applyStatus(state, "7", "approved").oldIdToDelete, null);
});

test("a status for an unknown template changes nothing", () => {
  assert.strictEqual(applyStatus({ templateId: "7", status: "approved" }, "99", "approved"), null);
  assert.strictEqual(applyStatus(undefined, "99", "approved"), null);
});

test("sending uses the live approved template and ignores a pending one", () => {
  const state = { templateId: "7", status: "approved", submittedText: text("old"), pending: { templateId: "8", status: "approved", submittedText: text("new") } };
  assert.deepStrictEqual(sendable(state), { templateId: "7", submittedText: text("old") });
  assert.strictEqual(sendable({ templateId: "7", status: "under_review", pending: { templateId: "8", status: "approved" } }), null);
  assert.strictEqual(sendable({ pending: { templateId: "8", status: "approved" } }), null);
  assert.strictEqual(sendable(undefined), null);
});

test("matchTemplate finds the event and which slot holds the id", () => {
  const doc = { a: { arattai: { templateId: "1", pending: { templateId: "2" } } }, b: { arattai: { templateId: "3" } } };
  assert.deepStrictEqual(matchTemplate(doc, "1"), { key: "a", slot: "live" });
  assert.deepStrictEqual(matchTemplate(doc, "2"), { key: "a", slot: "pending" });
  assert.strictEqual(matchTemplate(doc, "9"), null);
  assert.strictEqual(matchTemplate(doc, ""), null);
});
