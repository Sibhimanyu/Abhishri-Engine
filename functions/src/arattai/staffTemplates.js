// One Arattai template per staff notification event, managed from Settings > Staff
// Notifications. The wording is in shared/staffMessages.mjs (edited text in
// configs/staff_messages); this file creates, submits, edits, tracks and deletes the
// matching Arattai templates and records the state at
//   configs/staff_messages -> { [eventKey]: { title, body, arattai: {
//     templateId, status, rejectedReason?, submittedAt, approvedAt?, submittedText: { title, body }, version,
//     pending?: { templateId, status, submittedAt, submittedText, version, rejectedReason? }, lastError } } }
// status: draft | under_review | approved | rejected | update_required (no state = not submitted).
// Only the server writes `arattai` (Admin SDK); the doc is admin-only in firestore.rules.
// Submitting again while a template is under review deletes it at Arattai and creates a
// fresh one (Arattai refuses edits during review), which restarts the review.
// Resubmitting an APPROVED template creates `{name}_v{n}` as `pending` (Arattai refuses edits to
// approved ones); the old one keeps sending until the new one is approved. See ./templateLifecycle.js.
// Sandbox mode simulates: submitting marks the template approved straight away.
const admin = require("firebase-admin");
const logger = require("firebase-functions/logger");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { resolveAccess } = require("../shared/access");
const { getProvider } = require("./provider");
const live = require("./live");
const { P } = require("./store");
const { planSubmit, applyStatus, matchTemplate, DELETE, NOW } = require("./templateLifecycle");

const messages = () => import("../shared/staffMessages.mjs");
const messagesRef = () => admin.firestore().collection("configs").doc("staff_messages");

async function requireAdmin(auth) {
  if (!auth?.uid) throw new HttpsError("unauthenticated", "Please sign in.");
  const access = await resolveAccess(auth);
  if (!access?.isAdmin) throw new HttpsError("permission-denied", "Only admins can manage staff notification templates.");
}

async function context() {
  const [m, snap, main] = await Promise.all([
    messages(),
    messagesRef().get(),
    admin.firestore().collection("configs").doc(P.config).get(),
  ]);
  const config = main.exists ? main.data() : {};
  const provider = getProvider(config);
  return { m, doc: snap.exists ? snap.data() : {}, config, provider };
}

function checkKey(m, key) {
  if (!Object.prototype.hasOwnProperty.call(m.EVENTS, key)) throw new HttpsError("invalid-argument", "Unknown notification.");
}

function liveReady(config) {
  const missing = live.missingSettings(config);
  if (missing.length) throw new HttpsError("failed-precondition", `Arattai Live is missing: ${missing.join(", ")}. Fill them in Settings → Arattai Config.`);
}

/** Turn the lifecycle's DELETE/NOW sentinels into Firestore values, at any depth. */
function resolve(v) {
  if (v === DELETE) return FieldValue.delete();
  if (v === NOW) return Timestamp.now();
  if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Timestamp) && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
  }
  return v;
}

const setState = (key, arattai) => messagesRef().set({ [key]: { arattai: resolve(arattai) } }, { merge: true });

/** Record a failure on the event without losing the rest of its state. */
const recordError = (key, err) => messagesRef().set({ [key]: { arattai: { lastError: String(err?.message || err).slice(0, 500) } } }, { merge: true });

/** Run one Arattai call; on failure log it (event, operation, Arattai's message) and rethrow. */
async function step(key, operation, fn) {
  try {
    return await fn();
  } catch (err) {
    logger.error(`Staff templates: ${operation} failed for ${key}`, { event: key, operation, error: String(err?.message || err), code: err?.code });
    throw err;
  }
}

/** Create (or edit) the event's template, then send it for review. */
const submitStaffTemplate = onCall(async (request) => {
  await requireAdmin(request.auth);
  const key = String(request.data?.key || "");
  const { m, doc, config, provider } = await context();
  checkKey(m, key);
  const state = doc[key]?.arattai || {};
  const wording = m.mergeMessages(doc)[key];
  let payload;
  try {
    payload = m.buildTemplatePayload(key, wording);
  } catch (err) {
    throw new HttpsError("invalid-argument", err.message);
  }
  const submittedText = { title: wording.title, body: wording.body };

  if (provider.mode !== "live") {
    await setState(key, {
      templateId: state.templateId || `sandbox_${payload.name}`, status: "approved", rejectedReason: DELETE,
      submittedAt: NOW, approvedAt: NOW, submittedText, lastError: null,
    });
    return { ok: true, status: "approved", mode: "sandbox" };
  }

  liveReady(config);
  try {
    const plan = planSubmit(state, payload.name);
    const pending = plan.target === "pending";
    // A pending template is its own object inside `arattai`; the live fields stay as they are.
    const record = (fields) => setState(key, pending ? { pending: fields } : fields);
    if (plan.deleteId) {
      // Arattai refuses edits while a template is under review, but allows deleting it
      // and creating a new one with the same name: replace it and restart the review.
      await step(key, "delete template", () => live.deleteTemplate(config, plan.deleteId));
      // Forget the deleted ID straight away, so a failed create is retried as a create.
      await (pending ? setState(key, { pending: DELETE }) : record({ templateId: DELETE, status: "draft" }));
    }
    const body = { ...payload, name: plan.name };
    let id = plan.editId;
    if (id) await step(key, "update template", () => live.updateTemplate(config, id, body));
    else id = (await step(key, "create template", () => live.createTemplate(config, body))).id;
    if (!id) throw new HttpsError("internal", "Arattai didn't return a template ID.");
    // Remember the ID before submitting, so a failed submit can be retried.
    await record({ templateId: id, status: "draft", submittedText, version: plan.version, ...(pending ? {} : { lastError: null }) });
    await step(key, "submit template", () => live.submitTemplate(config, id));
    await record({ status: "under_review", rejectedReason: DELETE, submittedAt: NOW, ...(pending ? {} : { approvedAt: DELETE }) });
    await setState(key, { lastError: null });
    return { ok: true, status: "under_review", mode: "live", pending };
  } catch (err) {
    await recordError(key, err).catch(() => {});
    throw err;
  }
});

/** Carry out an applyStatus result: record it, and delete the template a promotion replaced (best effort). */
async function recordStatus(key, config, result) {
  await setState(key, result.update);
  if (result.oldIdToDelete && config) {
    await live.deleteTemplate(config, result.oldIdToDelete).catch((err) => {
      logger.error(`Staff templates: couldn't delete the replaced template for ${key}`, { event: key, operation: "delete old template", templateId: result.oldIdToDelete, error: String(err?.message || err) });
    });
  }
}

const IN_REVIEW = new Set(["draft", "under_review"]);

/**
 * Ask Arattai for the status of the event templates and record any change. `onlyInReview`
 * checks just the ones still waiting for a decision (what the schedule does); the admin's
 * "Refresh statuses" checks all of them.
 */
async function syncStatuses({ onlyInReview = false } = {}) {
  const { m, doc, config, provider } = await context();
  if (provider.mode !== "live") return { mode: "sandbox", checked: 0 };
  liveReady(config);
  let checked = 0;
  for (const key of Object.keys(m.EVENTS)) {
    const state = doc[key]?.arattai;
    // The pending one last: if it is approved it replaces the live one.
    const ids = [
      [state?.templateId, state?.status],
      [state?.pending?.templateId, state?.pending?.status],
    ].filter(([id, status]) => id && (!onlyInReview || IN_REVIEW.has(status))).map(([id]) => id);
    for (const id of ids) {
      try {
        const t = await step(key, "read template status", () => live.getTemplate(config, id));
        const result = applyStatus(state, id, t.status, t.reason);
        if (!result) continue;
        await recordStatus(key, config, result);
        checked++;
      } catch (err) {
        await recordError(key, err).catch(() => {});
      }
    }
  }
  return { mode: "live", checked };
}

/** Ask Arattai for the current status of every template that has been created. */
const refreshStaffTemplates = onCall(async (request) => {
  await requireAdmin(request.auth);
  return { ok: true, ...(await syncStatuses()) };
});

/**
 * Arattai's approval webhook doesn't always arrive (the sign-in template's approval on
 * 2026-12-03 never did), and nothing else asked again, so a template could sit at "under
 * review" here long after Arattai approved it. The webhook stays the fast path; this makes
 * the status converge on its own.
 */
const syncStaffTemplateStatuses = onSchedule({ schedule: "every 30 minutes", timeZone: "Asia/Kolkata" }, async () => {
  const { checked } = await syncStatuses({ onlyInReview: true });
  if (checked) logger.info("Staff templates: statuses updated from Arattai", { checked });
});

/** Delete the event's template (and any pending one) at Arattai and forget them here. The wording is kept. */
const deleteStaffTemplate = onCall(async (request) => {
  await requireAdmin(request.auth);
  const key = String(request.data?.key || "");
  const { m, doc, config, provider } = await context();
  checkKey(m, key);
  const state = doc[key]?.arattai;
  if (!state) return { ok: true };
  if (provider.mode === "live") {
    const ids = [state.templateId, state.pending?.templateId].filter(Boolean);
    if (ids.length) liveReady(config);
    for (const id of ids) await step(key, "delete template", () => live.deleteTemplate(config, id));
  }
  await messagesRef().set({ [key]: { arattai: FieldValue.delete() } }, { merge: true });
  return { ok: true };
});

/**
 * Send one approved template as a test to one of the test numbers (shared/staffMessages.mjs
 * TEST_NUMBERS), with the event's sample values. Admin-only. Not behind the staff-notifications
 * switch: it is how an admin checks a template before switching anything on.
 */
const sendStaffTemplateTest = onCall(async (request) => {
  await requireAdmin(request.auth);
  const key = String(request.data?.key || "");
  const { m, doc, config, provider } = await context();
  checkKey(m, key);
  const plan = m.templateTestPlan(key, Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, v?.arattai])), request.data?.phone);
  if (plan.error) throw new HttpsError("failed-precondition", plan.error);
  if (provider.mode === "live") liveReady(config);
  const template = { name: plan.templateId, arattai: { id: plan.templateId, type: plan.type, language: "en" } };
  await step(key, "send test", () => provider.sendNotification({ to: { phone: plan.to }, message: { event: key, values: plan.values }, template }))
    .catch((err) => { throw new HttpsError("internal", `Arattai didn't send it: ${String(err?.message || err).slice(0, 300)}`); });
  logger.info("Staff templates: test sent", { event: key, by: request.auth.uid, mode: provider.mode });
  return { ok: true, mode: provider.mode };
});

/** The messagetemplate.approval.updated webhook: find the event by templateId and record the outcome. */
async function applyTemplateApproval({ templateId, status, reason }) {
  const snap = await messagesRef().get();
  const data = snap.exists ? snap.data() : {};
  const found = matchTemplate(data, templateId);
  if (!found) {
    logger.info("Staff templates: approval for an unknown template", { templateId });
    return false;
  }
  const result = applyStatus(data[found.key].arattai, templateId, status, reason);
  const main = await admin.firestore().collection("configs").doc(P.config).get();
  const config = main.exists ? main.data() : {};
  await recordStatus(found.key, getProvider(config).mode === "live" ? config : null, result);
  return true;
}

module.exports = { submitStaffTemplate, sendStaffTemplateTest, refreshStaffTemplates, syncStaffTemplateStatuses, deleteStaffTemplate, applyTemplateApproval };
