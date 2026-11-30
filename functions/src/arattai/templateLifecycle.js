// The life of a staff notification's Arattai template, as pure decisions (no Firestore, no
// Arattai). staffTemplates.js carries them out. State, per event, in
// configs/staff_messages -> { [event]: { arattai } }:
//   live:    templateId, status, submittedText, submittedAt, approvedAt, version  (what sends)
//   pending: { templateId, status, submittedAt, submittedText, version, rejectedReason? }
// Arattai refuses edits to an approved template, so resubmitting one creates the next
// version `{base}_v{n}` as `pending`. The approved one keeps sending until the pending one is
// approved; then it is promoted to live and the old one is deleted.

/** Sentinels the caller maps to FieldValue.delete() and Timestamp.now(). */
const DELETE = Symbol("delete");
const NOW = Symbol("now");

const MAX_NAME = 120;

const versionedName = (base, version) => {
  if (version <= 1) return base;
  const suffix = `_v${version}`;
  return base.slice(0, MAX_NAME - suffix.length) + suffix;
};

/** What to do when the admin submits: { target: 'live'|'pending', version, name, deleteId, editId }. */
function planSubmit(state, baseName) {
  const s = state || {};
  const liveVersion = s.version || 1;
  const make = (target, version, extra) => ({ target, version, name: versionedName(baseName, version), deleteId: null, editId: null, ...extra });
  if (!s.templateId) return make("live", 1);
  if (s.status === "approved") {
    if (s.pending?.templateId) return make("pending", s.pending.version || liveVersion + 1, { deleteId: s.pending.templateId });
    return make("pending", liveVersion + 1);
  }
  if (s.status === "under_review") return make("live", liveVersion, { deleteId: s.templateId });
  return make("live", liveVersion, { editId: s.templateId });
}

/**
 * Arattai reported `status` for template `templateId`. Returns { update, oldIdToDelete }
 * where `update` is a partial `arattai` object to merge, or null when the id isn't ours.
 */
function applyStatus(state, templateId, status, reason) {
  const s = state || {};
  if (!templateId) return null;
  if (s.pending?.templateId === templateId) {
    if (status === "approved") {
      return {
        update: {
          templateId, status: "approved", version: s.pending.version, submittedText: s.pending.submittedText,
          submittedAt: s.pending.submittedAt, approvedAt: NOW, rejectedReason: DELETE, pending: DELETE, lastError: null,
        },
        oldIdToDelete: s.templateId || null,
      };
    }
    return { update: { pending: { status, rejectedReason: status === "rejected" && reason ? reason : DELETE }, lastError: null }, oldIdToDelete: null };
  }
  if (s.templateId === templateId) {
    const update = { status, lastError: null };
    if (status === "approved") {
      if (s.status !== "approved") update.approvedAt = NOW;
      update.rejectedReason = DELETE;
    } else {
      update.rejectedReason = reason || DELETE;
    }
    return { update, oldIdToDelete: null };
  }
  return null;
}

/** The live approved template to send with: { templateId, submittedText }, or null. Pending is never used. */
function sendable(state) {
  if (!state || state.status !== "approved" || !state.templateId) return null;
  return { templateId: state.templateId, submittedText: state.submittedText };
}

/** { key, slot: 'live'|'pending' } for the event holding template `id`, or null. `doc` is configs/staff_messages. */
function matchTemplate(doc, id) {
  if (!id) return null;
  for (const key of Object.keys(doc || {})) {
    const a = doc[key]?.arattai;
    if (a?.templateId === id) return { key, slot: "live" };
    if (a?.pending?.templateId === id) return { key, slot: "pending" };
  }
  return null;
}

module.exports = { planSubmit, applyStatus, sendable, matchTemplate, DELETE, NOW };
