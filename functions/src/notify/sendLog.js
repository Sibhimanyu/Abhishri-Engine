// The notification log (Settings > Activity > Notification log, Firestore notification_log,
// admin-read-only): one entry for every Arattai and WhatsApp message the system sends.
//
// Every Arattai send goes through the provider (arattai/provider.js getProvider), which is
// wrapped here by withSendLog, so a new caller is logged without doing anything. WhatsApp sends
// go through postWhatsApp in whatsapp/send.js, which calls writeLog. Staff notifications are
// logged once per notification by notify/dispatch.js (not once per recipient), through the same
// helpers.
//
// Entry shape (the one dispatch.js always wrote, plus channel and source; old entries without
// them are Arattai staff notifications):
//   { at, channel: 'arattai'|'whatsapp', source, kind, audience, title, text, results: { [channel]: { status, mode?, error?, ... } } }
//
// Never logged: sign-in codes or any message text for them (title "Sign-in code", masked number).
// Inbox replies and broadcasts get a short preview. Logging is best-effort and never fails a send.
const admin = require("firebase-admin");
const logger = require("firebase-functions/logger");
const { FieldValue } = require("firebase-admin/firestore");

const SOURCES = { staff: "staff notification", code: "sign-in code", reply: "inbox reply", broadcast: "broadcast", whatsapp: "whatsapp" };
const PREVIEW_CHARS = 80;
const COLLECTION = "notification_log";

const digits = (v) => String(v || "").replace(/[^\d]/g, "");

/** "919876543210" -> "+91 98••• ••210". Ten-digit numbers have no country code. */
function maskPhone(v) {
  const d = digits(v);
  if (d.length < 8) return d ? "••••" : "";
  const tail = `••• ••${d.slice(-3)}`;
  return d.length > 10 ? `+${d.slice(0, d.length - 10)} ${d.slice(-10, -8)}${tail}` : `${d.slice(0, 2)}${tail}`;
}

/** The first ~80 characters of a message, on one line. */
function preview(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > PREVIEW_CHARS ? `${t.slice(0, PREVIEW_CHARS - 1)}…` : t;
}

const plainPhone = (v) => { const d = digits(v); return d ? `+${d}` : ""; };

/** The notification_log document (without `at`) for one send. Pure. */
function buildEntry({ channel, source, kind, title, text = "", audience, result }) {
  return { channel, source, kind: kind || source, audience: audience || "", title: title || kind || source, text, results: { [channel]: result } };
}

/** Writes an entry. Never throws. */
async function writeLog(entry) {
  try {
    await admin.firestore().collection(COLLECTION).add({ at: FieldValue.serverTimestamp(), ...entry });
  } catch (err) {
    logger.warn("Notify: couldn't write notification_log", err.message);
  }
}

const resultOf = (error, mode) => (error
  ? { status: "failed", ...(mode ? { mode } : {}), error: String(error.message || error).slice(0, 300) }
  : { status: "sent", ...(mode ? { mode } : {}) });

/**
 * The entry for a broadcast so far, given what the batches before it left (`prev`, the stored
 * entry or {}) and this batch. A broadcast goes out in batches but is ONE log entry. Pure.
 */
function broadcastEntry(prev, { title, mode, recipients, errors }) {
  const total = (prev.recipients || 0) + recipients.length;
  const failed = (prev.failedCount || 0) + recipients.filter((r) => errors.get(r.phone)).length;
  const sent = total - failed;
  const failures = [...(prev.results?.arattai?.failed || [])];
  for (const r of recipients) {
    if (errors.get(r.phone) && failures.length < 5) failures.push({ to: maskPhone(r.phone), error: String(errors.get(r.phone)).slice(0, 200) });
  }
  const status = failed === 0 ? "sent" : sent === 0 ? "failed" : "partial";
  return {
    ...buildEntry({ channel: "arattai", source: SOURCES.broadcast, title: preview(title), audience: `${total} recipient${total === 1 ? "" : "s"}`, result: { status, mode, sent, failed: failures } }),
    recipients: total, sentCount: sent, failedCount: failed,
  };
}

async function logBroadcast({ id, ...batch }) {
  try {
    const db = admin.firestore();
    const ref = db.collection(COLLECTION).doc(`broadcast_${id}`);
    await db.runTransaction(async (tx) => {
      const prev = (await tx.get(ref)).data() || {};
      tx.set(ref, { ...broadcastEntry(prev, batch), at: prev.at || FieldValue.serverTimestamp() });
    });
  } catch (err) {
    logger.warn("Notify: couldn't write notification_log", err.message);
  }
}

async function logNotification(args, logAs, mode, error) {
  const source = logAs?.source || SOURCES.staff;
  const to = args.to || {};
  const audience = to.phone ? (source === SOURCES.code ? maskPhone(to.phone) : plainPhone(to.phone)) : "Arattai group";
  const title = source === SOURCES.code ? "Sign-in code" : (logAs?.title || args.message?.title || args.message?.event || source);
  await writeLog(buildEntry({ channel: "arattai", source, kind: logAs?.kind, title, audience, result: resultOf(error, mode) }));
}

/**
 * Wraps an Arattai provider so sendNotification, sendText and sendTemplate each leave a log
 * entry. Callers may pass `logAs` with the call: { source, title, broadcastId } to name it, or
 * `false` when they log the send themselves (dispatch.js does, once per notification).
 * Everything else on the provider is untouched.
 */
function withSendLog(provider) {
  const mode = provider.mode;
  return {
    ...provider,

    async sendNotification({ logAs, ...rest } = {}) {
      try {
        const out = await provider.sendNotification(rest);
        if (logAs !== false) await logNotification(rest, logAs, mode, null);
        return out;
      } catch (err) {
        if (logAs !== false) await logNotification(rest, logAs, mode, err);
        throw err;
      }
    },

    async sendText({ logAs, ...rest } = {}) {
      let error = null;
      try { return await provider.sendText(rest); } catch (err) { error = err; throw err; } finally {
        if (logAs !== false) {
          await writeLog(buildEntry({ channel: "arattai", source: logAs?.source || SOURCES.reply, title: preview(rest.text), audience: plainPhone(rest.to), result: resultOf(error, mode) }));
        }
      }
    },

    async sendTemplate({ logAs, ...rest } = {}) {
      let results = null, error = null;
      try { results = await provider.sendTemplate(rest); return results; } catch (err) { error = err; throw err; } finally {
        if (logAs !== false) {
          const recipients = rest.recipients || [];
          const errors = new Map(recipients.map((r) => [r.phone, error ? (error.message || "failed") : null]));
          (results || []).forEach((res, i) => { const p = res.phone || recipients[i]?.phone; if (p) errors.set(p, res.error || (res.messageId ? null : "failed")); });
          await logBroadcast({
            id: logAs?.broadcastId || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            title: logAs?.title || rest.template?.name || "Broadcast", mode, recipients, errors,
          });
        }
      }
    },
  };
}

module.exports = { SOURCES, maskPhone, preview, buildEntry, broadcastEntry, writeLog, withSendLog, resultOf };
