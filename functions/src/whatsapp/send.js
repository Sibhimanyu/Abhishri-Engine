
// WhatsApp (Fast2SMS) chat inbox: staff replies and reactions, and the wallet check.
// Broadcasts and template sync were retired (docs/adr/0006-whatsapp-inbox-kept-broadcasts-retired.md).
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const axios = require("axios");
const { verifiedEmail } = require("../shared/access");
const { BUSINESS, storeReaction } = require("./reactions");
const { replayPendingEvents } = require("./webhook");
const { SOURCES, buildEntry, writeLog, preview, resultOf } = require("../notify/sendLog");

async function getAllowedUser(auth) {
  if (!auth?.uid) return null;
  const db = admin.firestore();
  const uidDoc = await db.collection("allowed_users").doc(auth.uid).get();
  if (uidDoc.exists) return uidDoc.data();
  const email = verifiedEmail(auth);
  if (email) {
    const emailDoc = await db.collection("allowed_users").doc(email).get();
    if (emailDoc.exists) return emailDoc.data();
  }
  return null;
}

function hasWhatsAppAccess(user) {
  if (!user) return false;
  if (user.isAdmin) return true;
  const wa = user.permissions?.whatsapp_sender;
  if (wa?.access || wa?.manage || wa?.broadcast) return true;
  return false;
}

async function verifyAdmin(auth) {
  if (!auth || !auth.uid || !auth.token.email) throw new HttpsError("unauthenticated", "User must be logged in.");
  const user = await getAllowedUser(auth);
  if (!hasWhatsAppAccess(user)) {
    const role = user?.role || "staff";
    const roleDoc = await admin.firestore().collection("permission_groups").doc(role).get();
    const roleWa = roleDoc.data()?.permissions?.whatsapp_sender;
    if (!roleWa?.access && !roleWa?.manage && !roleWa?.broadcast) {
      throw new HttpsError("permission-denied", "User does not have required permissions.");
    }
  }
}

async function getWhatsAppConfig() {
  const snapshot = await admin.firestore().collection("configs").doc("whatsapp_main").get();
  const config = snapshot.data();
  if (!config.apiKey || !config.wabaId || !config.phoneNumberId) {
    throw new HttpsError("failed-precondition", "WhatsApp config is incomplete");
  }
  
  // Sanitize to prevent accidental whitespace or quotes from copy-pasting
  config.apiKey = String(config.apiKey).trim().replace(/^["']|["']$/g, '');
  config.wabaId = String(config.wabaId).trim().replace(/^["']|["']$/g, '');
  config.phoneNumberId = String(config.phoneNumberId).trim().replace(/^["']|["']$/g, '');
  
  return config;
}

exports.checkWhatsAppWallet = onCall(async (request) => {
  await verifyAdmin(request.auth);
  const config = await getWhatsAppConfig();
  try {
    const response = await axios.post('https://www.fast2sms.com/dev/wallet', null, {
      headers: { 'authorization': config.apiKey }
    });
    return response.data;
  } catch (error) { 
    throw new HttpsError("unknown", error.response?.data?.message || error.message); 
  }
});

/**
 * The ids a Fast2SMS send response gives a message: `requestId` (Fast2SMS's) and `wamid` (Meta's),
 * whichever are present. `messageId` stays the first of them, as before.
 */
function sendIds(data) {
  const requestId = data?.request_id || null;
  const wamid = data?.messages?.[0]?.id || (requestId ? (data?.message_id || data?.id || null) : null);
  const messageId = requestId || wamid || data?.id || data?.message_id || null;
  return { requestId, wamid, messageId };
}

/**
 * The one place a WhatsApp message goes out (Fast2SMS): every send posts through here, so every
 * send leaves a notification_log entry (best-effort), success or failure. `to` and `title`
 * (a preview) go in the entry; throws what axios throws.
 */
async function postWhatsApp(config, payload, { to, title, timeout }) {
  let error = null;
  try {
    return await axios.post(`https://www.fast2sms.com/dev/whatsapp/v24.0/${config.phoneNumberId}/messages`, payload, {
      headers: { "Authorization": config.apiKey, "Content-Type": "application/json" }, ...(timeout ? { timeout } : {}),
    });
  } catch (err) {
    error = new Error(err.response?.data?.message || err.message);
    throw err;
  } finally {
    const phone = String(to || "").replace(/[^\d]/g, "");
    await writeLog(buildEntry({ channel: "whatsapp", source: SOURCES.whatsapp, title: preview(title), audience: phone ? `+${phone}` : "", result: resultOf(error) }));
  }
}

exports.sendWhatsAppMessage = onCall(async (request) => {
  await verifyAdmin(request.auth);
  const config = await getWhatsAppConfig();
  const { to, text, messageKey } = request.data;
  if (messageKey && !/^[-_A-Za-z0-9]{1,40}$/.test(messageKey)) throw new HttpsError("invalid-argument", "Bad message key.");
  const db = admin.database(), ts = Date.now(), recipientPhone = String(to).replace(/[^\d]/g, "");
  const key = messageKey || db.ref().push().key;
  const msgRef = db.ref(`whatsapp_conversations/${recipientPhone}/messages/${key}`);
  const base = { from: "business", to, message: text, type: "text", timestamp: ts, direction: "outbound" };
  try {
    // File the message first (status processing) so only the provider ids are left to write afterwards.
    await msgRef.update({ ...base, status: "processing" });
    const response = await postWhatsApp(config, {
      messaging_product: "whatsapp", to: String(to).replace("+", ""), type: "text", text: { body: text }
    }, { to, title: text, timeout: 30000 });
    const { requestId, wamid, messageId } = sendIds(response.data);
    if (messageId) {
      // One write for the ids and the preview, then replay receipts/reactions that beat us here.
      const ids = { messageId, ...(requestId ? { requestId } : {}), ...(wamid ? { wamid } : {}) };
      const prefix = `whatsapp_conversations/${recipientPhone}`;
      await db.ref().update({
        [`${prefix}/messages/${key}/messageId`]: ids.messageId,
        [`${prefix}/messages/${key}/requestId`]: ids.requestId || null,
        [`${prefix}/messages/${key}/wamid`]: ids.wamid || null,
        [`${prefix}/metadata/lastMessage`]: text,
        [`${prefix}/metadata/timestamp`]: ts,
        [`${prefix}/metadata/phoneNumber`]: to,
      });
      await replayPendingEvents(db, [messageId, requestId, wamid]).catch((e) => logger.warn("Replay of pending events failed", e.message));
    }
    return response.data;
  } catch (error) {
    // Never leave the message showing "processing" for a send that didn't go through.
    await msgRef.update({ status: "failed", error: error.response?.data?.message || error.message }).catch(() => {});
    throw new HttpsError("internal", error.message);
  }
});

/**
 * Staff react to a parent's message (emoji "" removes our reaction). Same permission as
 * sendWhatsAppMessage. Meta's reaction message goes through the same Fast2SMS endpoint as text,
 * then the reaction is stored on the message so the chat shows it at once.
 */
exports.sendWhatsAppReaction = onCall(async (request) => {
  await verifyAdmin(request.auth);
  const { to, messageId } = request.data || {};
  const emoji = typeof request.data?.emoji === "string" ? request.data.emoji.trim() : "";
  const phone = String(to || "").replace(/[^\d]/g, "");
  if (!phone || !messageId || typeof messageId !== "string") throw new HttpsError("invalid-argument", "A recipient and message are required.");
  if (emoji.length > 16) throw new HttpsError("invalid-argument", "That isn't an emoji.");
  const config = await getWhatsAppConfig();
  try {
    await postWhatsApp(config, {
      messaging_product: "whatsapp", recipient_type: "individual", to: phone, type: "reaction", reaction: { message_id: messageId, emoji },
    }, { to: phone, title: emoji ? `Reaction ${emoji}` : "Reaction removed" });
  } catch (error) {
    throw new HttpsError("internal", error.response?.data?.message || error.message);
  }
  await storeReaction(admin.database(), { conversationId: phone, targetId: messageId, key: BUSINESS, from: BUSINESS, emoji, at: Date.now() });
  return { ok: true };
});
