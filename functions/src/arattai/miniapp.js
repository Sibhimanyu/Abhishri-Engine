const { onCall, HttpsError } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const { P } = require("./store");
const { getMiniAppSession, closeMiniAppSession, asHttps } = require("./live");

/**
 * Arattai opens our parent page inside a chat with ?user_data_key=<key>. This exchanges the
 * key for the parent's name and phone, and if that number is a parent on a student record,
 * hands back a Firebase custom token so the existing parent portal opens without an SMS code.
 *
 * No chooser: the number alone decides (auth/teacherCode whoIsThis). An active staff member
 * with Arattai sign-in on gets a staff session (uid teacher_<staffId>, claims
 * { via: "arattai-teacher", staffId, source: "miniapp" }), the same as the website's code
 * sign-in; otherwise a parent gets the parent session. A number that is both opens the
 * staff app.
 *
 * The parent session is uid `arattai_<digits>` with claims { portalPhone, via: "arattai" }. It has no
 * email, so it can never match a staff account, and the rules/callables treat it like a
 * phone-code parent (see isPhoneSession in shared/access.js and firestore.rules).
 */

// Arattai's key format isn't documented (base64-style keys may contain + / =), so accept any
// printable, non-space key; it is URL-encoded when we call Arattai.
const KEY_PATTERN = /^[\x21-\x7e]{8,512}$/;

/** Arattai's "91-9999999911" as E.164 ("+919999999911"), or null. */
async function toE164(arattaiPhone) {
  const { normalizePhone } = await import("../shared/phone.mjs");
  const s = String(arattaiPhone || "").trim();
  if (!/^\+?\d{1,4}-\d{6,14}$/.test(s) && !/^\+?\d{8,15}$/.test(s)) return null;
  return normalizePhone(`+${s.replace(/^\+/, "").replace(/\D/g, "")}`);
}

exports.toE164 = toE164;

exports.startArattaiMiniApp = onCall(async (request) => {
  const key = request.data?.key;
  logger.info("Arattai mini app: start", { keyLen: typeof key === "string" ? key.length : null });
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
    logger.warn("Arattai mini app: rejected key format", { keyLen: typeof key === "string" ? key.length : null });
    throw new HttpsError("invalid-argument", "Missing or invalid link.");
  }

  const snap = await admin.firestore().collection("configs").doc(P.config).get();
  const config = snap.exists ? snap.data() : {};
  if (config.mode !== "live") {
    throw new HttpsError("failed-precondition", "Arattai isn't connected.");
  }

  let session;
  try {
    session = await getMiniAppSession(config, key);
  } catch (err) {
    logger.warn("Arattai mini app: key exchange failed", err.status, err.code);
    // Expired, used or unknown keys come back as 4xx.
    if (err.status >= 400 && err.status < 500 && err.status !== 429 && err.status !== 401 && err.status !== 403) {
      throw new HttpsError("not-found", "This link has expired.");
    }
    throw asHttps(err);
  }

  const phone = await toE164(session.phone);
  if (!phone) {
    await closeMiniAppSession(config, key);
    // Arattai sometimes sends the session without name or phone (consent not given yet, or a
    // setting on its side); the page then offers the usual text-code sign-in instead.
    logger.info("Arattai mini app: session without a phone");
    return { ok: false, reason: "no-phone" };
  }
  const last4 = phone.slice(-4);

  const { signIn, mintTeacherToken, mintParentToken } = require("../auth/teacherSignIn");
  // One decision from the number Arattai shared (it stands in for the one-time code): staff
  // (admit() passes) opens the staff app, else a parent opens the parent view, else the
  // welcome. A number that is both gets the staff app. No chooser.
  const who = await signIn().whoIsThis(phone, { source: "miniapp" });
  if (who.kind !== "staff" && who.kind !== "parent") {
    logger.info("Arattai mini app: number not registered", { last4, kind: who.kind });
    await closeMiniAppSession(config, key);
    return { ok: false, reason: "not-registered", name: session.name, ...(who.kind === "disabled" ? { staffDisabled: true } : {}) };
  }

  const token = who.kind === "staff"
    ? await mintTeacherToken(who.staff)
    : await mintParentToken(phone, session.name);

  await closeMiniAppSession(config, key);
  logger.info("Arattai mini app: signed in", { last4, as: who.kind });
  // `token` is the one session to sign in with; `as` says which app it opens.
  // options/tokens only keep a page cached before this change working.
  return { ok: true, token, as: who.kind, options: [who.kind], tokens: { [who.kind]: token }, name: session.name };
});
