// Teacher sign-in with a one-time code sent on Arattai (the logic is in ./teacherCode.js).
//
//   requestTeacherCode({ phone })        always { ok: true }; sends a code if the number is an
//                                        allowed teacher (staff/{id}.arattaiSignIn === true)
//   verifyTeacherCode({ phone, code })   { token, name } for signInWithCustomToken
//
// Each teacher is their own account: uid teacher_<staffId>, with allowed_users/teacher_<staffId>
// { role: 'teacher' | 'staff' (staff.appRole), ... }. The token carries { via: 'arattai-teacher', staffId } and NO
// portalPhone, so it is not a parent session and not a phone session (see isPhoneSession in
// firestore.rules). The shared email teacher login is untouched.
// Codes live in sign_in_codes/{hash of phone}, which no client can read (firestore.rules).
const admin = require("firebase-admin");
const crypto = require("crypto");
const logger = require("firebase-functions/logger");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { createTeacherSignIn, normalizePhone, MAX_ATTEMPTS } = require("./teacherCode");
const {isLeft} = require("./staffAccess");
const { getProvider } = require("../arattai/provider");
const { P } = require("../arattai/store");
const { sendable } = require("../arattai/templateLifecycle");

const EVENT = "signInCode";
const db = () => admin.firestore();
const codes = () => db().collection("sign_in_codes");

const store = {
  async findStaffByPhone(phone) {
    // Phones are stored as typed ("98765 43210"), so compare them normalised, over the few
    // staff an admin has switched on.
    const snap = await db().collection("staff").where("arattaiSignIn", "==", true).get();
    const hit = snap.docs.find((d) => !isLeft(d.data()) && normalizePhone(d.data().phone) === phone);
    return hit ? { id: hit.id, ...hit.data() } : null;
  },
  async roleForEmail(email) {
    const snap = await db().collection("allowed_users").doc(email).get();
    return snap.exists ? snap.data() : null;
  },
  async getCode(key) {
    const snap = await codes().doc(key).get();
    return snap.exists ? snap.data() : null;
  },
  setCode: (key, rec) => codes().doc(key).set(rec),
  deleteCode: (key) => codes().doc(key).delete(),
  /** Counts a guess and returns the code as it was before; null when there is none or it is used up. */
  takeAttempt(key, max) {
    const ref = codes().doc(key);
    return db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const rec = snap.data();
      if ((rec.attempts || 0) >= max) return null;
      tx.update(ref, { attempts: (rec.attempts || 0) + 1 });
      return rec;
    });
  },
  async childCountForPhone(phone) {
    const { childrenFor } = require("../students/portal");
    return (await childrenFor(phone)).length;
  },
  async getAccount(uid) {
    const snap = await db().collection("allowed_users").doc(uid).get();
    return snap.exists ? snap.data() : null;
  },
  /** Creates the account with the role the staff record gives; an existing one has its details and role refreshed (disabled and the rest stay as an admin set them). */
  upsertAccount(uid, data) {
    const ref = db().collection("allowed_users").doc(uid);
    return db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const { role, ...details } = data;
      if (snap.exists) tx.update(ref, { role, ...details, displayName: details.name, lastSignInAt: admin.firestore.FieldValue.serverTimestamp() });
      else tx.set(ref, { role, ...details, displayName: details.name, createdAt: admin.firestore.FieldValue.serverTimestamp(), lastSignInAt: admin.firestore.FieldValue.serverTimestamp() });
    });
  },
};

/**
 * Sends the code with the approved "signInCode" Arattai template. Deliberately not behind the
 * staff-notifications master switch: signing in has to work with notifications off. Throws
 * (and the caller logs it) when the template isn't approved yet or Arattai refuses.
 */
const sender = {
  async send({ phone, code }) {
    const [main, msgs] = await Promise.all([
      db().collection("configs").doc(P.config).get(),
      db().collection("configs").doc("staff_messages").get(),
    ]);
    const provider = getProvider(main.exists ? main.data() : {});
    const state = sendable(msgs.exists ? msgs.data()[EVENT]?.arattai : null);
    if (!state) throw new Error("the sign-in code template isn't approved yet (Settings > Templates)");
    const { templateValues, mergeMessages } = await import("../shared/staffMessages.mjs");
    const wording = state.submittedText || mergeMessages(msgs.data())[EVENT];
    const message = { event: EVENT, values: templateValues(wording, { code }) };
    const template = { name: state.templateId, arattai: { id: state.templateId, type: "authentication", language: "en" } };
    await provider.sendNotification({ to: { phone }, message, template, logAs: { source: "sign-in code" } });
  },
};

const signIn = () => createTeacherSignIn({
  store,
  clock: { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
  random: {
    code: () => String(crypto.randomInt(0, 1000000)).padStart(6, "0"),
    salt: () => crypto.randomBytes(16).toString("hex"),
  },
  sender,
  log: (...args) => logger.warn(...args),
});

const requestTeacherCode = onCall(async (request) => {
  const phone = request.data?.phone;
  if (typeof phone !== "string" || phone.length > 40) throw new HttpsError("invalid-argument", "Enter your mobile number.");
  return signIn().requestCode(phone);
});

const verifyTeacherCode = onCall(async (request) => {
  const { phone, code } = request.data || {};
  if (typeof phone !== "string" || typeof code !== "string" || phone.length > 40 || code.length > 12) {
    throw new HttpsError("invalid-argument", "Enter your mobile number and the code.");
  }
  const result = await signIn().verifyCode(phone, code);
  if (!result.ok) {
    if (result.reason === "disabled") throw new HttpsError("permission-denied", "This account has been switched off. Contact the school office.");
    throw new HttpsError("invalid-argument", "That code didn't work. Check it, or ask for a new one.");
  }
  const token = result.parent ? await mintParentToken(result.phone, "", { source: "web" }) : await mintTeacherToken(result);
  return { token, name: result.name || "" };
});

/**
 * Turns an admitted teacher ({ uid, name, claims } from teacherCode's verifyCode/admit) into
 * a Firebase custom token, creating the auth user or re-enabling a disabled one. Shared by
 * the website code sign-in and the Arattai mini app so both mint the same kind of session.
 */
async function mintTeacherToken(result) {
  const auth = admin.auth();
  try {
    const user = await auth.getUser(result.uid);
    // Disabled by revokeStaffAccess when sign-in was switched off or they left. They passed
    // the eligibility check just now, so an admin has switched it back on.
    if (user.disabled) await auth.updateUser(result.uid, {disabled: false});
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    await auth.createUser({ uid: result.uid, displayName: result.name || undefined });
  }
  const token = await auth.createCustomToken(result.uid, result.claims);
  logger.info("Teacher sign-in: signed in", { staffId: result.claims.staffId, source: result.claims.source || "code" });
  return token;
}

/**
 * The parent session (uid arattai_<digits>, claims { portalPhone, via: "arattai" }), minted
 * for a number whoIsThis placed as a parent. Shared by the mini app and the website's code
 * sign-in, so both are the same session (getParentPortal accepts it; no email, never staff).
 * `extraClaims` records the way in ({ source: "web" }).
 */
async function mintParentToken(phone, name, extraClaims = {}, auth = admin.auth()) {
  const uid = `arattai_${phone.replace(/\D/g, "")}`;
  try {
    await auth.getUser(uid);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    await auth.createUser({ uid, displayName: name || undefined });
  }
  return auth.createCustomToken(uid, { portalPhone: phone, via: "arattai", ...extraClaims });
}

module.exports = { mintParentToken, requestTeacherCode, verifyTeacherCode, MAX_ATTEMPTS, signIn, mintTeacherToken };
