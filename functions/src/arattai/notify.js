// Staff notifications over Arattai (the events in shared/notifications.mjs).
// functions/src/notify/dispatch.js sends them through here.
//
// Settings live in configs/arattai_notify (admin-only, by the configs rule's default),
// edited in Settings > Staff Notifications:
//   enabled     master switch for staff notifications
//   appUrl      where message links point (default https://abhishri-academy.web.app)
//   groupId     an Arattai group for what goes to the admins. When empty, each admin gets
//               those messages as a direct message instead.
// (Old `template` and `phoneMap` fields are ignored: a person's one number is on their staff
// record, docs/adr/0008-staff-record-is-the-person.md.) Each event has its own Arattai template, made and
// tracked in configs/staff_messages (see ./staffTemplates.js); an event whose template isn't
// approved is not sent. The wording is in configs/staff_messages too (../notify/wording.js).
//
// Direct messages go to the person's one mobile: their staff record's phone (shared/person.mjs
// phoneOf). Anyone without one, or without a staff record, is skipped and listed in the
// notification log.
const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { resolveAccess, loadPersonFor } = require("../shared/access");
const { getProvider, normalizePhone } = require("./provider");
const { P } = require("./store");
const { sendable } = require("./templateLifecycle");

const DEFAULT_APP_URL = "https://abhishri-academy.web.app";

async function loadNotifyConfig() {
  const db = admin.firestore();
  const [notify, main] = await Promise.all([
    db.collection("configs").doc("arattai_notify").get(),
    db.collection("configs").doc(P.config).get(),
  ]);
  const cfg = notify.exists ? notify.data() : {};
  const staffMsgs = await db.collection("configs").doc("staff_messages").get().catch(() => null);
  const staffTemplates = {};
  Object.entries(staffMsgs?.exists ? staffMsgs.data() : {}).forEach(([key, v]) => {
    if (v?.arattai) staffTemplates[key] = v.arattai;
  });
  return {
    enabled: cfg.enabled === true,
    appUrl: String(cfg.appUrl || "").trim() || DEFAULT_APP_URL,
    groupId: String(cfg.groupId || "").trim(),
    staffTemplates,
    provider: getProvider(main.exists ? main.data() : {}),
  };
}

// The Arattai form of a stored E.164 number (digits with the country code), or null.
const arattaiPhone = (e164) => (e164 ? normalizePhone(e164) : null);

/**
 * A person's mobile for Arattai, from their staff record (shared/person.mjs):
 * { phone|null, source: 'staff record'|null, staffName, staffId|null }. `identity` is an
 * account id: an email, or a code-sign-in teacher's uid (teacher_<staffId>).
 */
async function resolvePhone(cfg, identity) {
  const raw = String(identity || "").trim();
  if (!raw) return { phone: null, source: null, staffName: "", staffId: null };
  const person = await loadPersonFor(raw.includes("@") ? raw.toLowerCase() : raw);
  if (!person) return { phone: null, source: null, staffName: "", staffId: null };
  const phone = arattaiPhone(person.phone);
  return { phone, source: phone ? "staff record" : null, staffName: person.name, staffId: person.staffId };
}

/** A staff member's mobile for Arattai, or null. */
async function phoneFor(cfg, email) {
  return (await resolvePhone(cfg, email)).phone;
}

/** App emails of everyone who is an admin. */
async function adminEmails() {
  const db = admin.firestore();
  const [byFlag, byRole] = await Promise.all([
    db.collection("allowed_users").where("isAdmin", "==", true).get(),
    db.collection("allowed_users").where("role", "==", "admin").get(),
  ]);
  const emails = new Set();
  [...byFlag.docs, ...byRole.docs].forEach((d) => {
    const email = String(d.data().email || (d.id.includes("@") ? d.id : "")).toLowerCase();
    if (email) emails.add(email);
  });
  return [...emails];
}

/**
 * Who would get a message for this audience: { group?, people: [{ email, phone|null }] }.
 * `audience` is { channel: true } (the admins) or { users: [emails] }.
 */
async function recipientsFor(cfg, audience) {
  if (audience.channel && cfg.groupId) return { group: cfg.groupId, people: [] };
  const emails = audience.channel ? await adminEmails() : [...new Set((audience.users || []).map((e) => (String(e).includes("@") ? String(e).toLowerCase() : String(e))))];
  const people = await Promise.all(emails.map(async (email) => ({ email, phone: await phoneFor(cfg, email) })));
  return { people };
}

/**
 * Send one notification. Never throws: returns what happened, for the notification log.
 *   { status: off | sent | partial | failed | skipped, sent, failed: [{ to, error }], skipped: [emails] }
 */
async function sendArattaiNotification(audience, message, cfgIn) {
  const cfg = cfgIn || await loadNotifyConfig();
  if (!cfg.enabled) return { status: "off" };
  // Each event is sent with its own template, and only once Arattai has approved it.
  const state = sendable(cfg.staffTemplates?.[message.event]);
  if (!state) {
    return { status: "skipped", reason: "template not approved", mode: cfg.provider.mode, sent: 0, failed: [], skipped: [] };
  }
  try {
    const { templateValues } = await import("../shared/staffMessages.mjs");
    // The approved template holds the text last submitted, so fill exactly its placeholders.
    const sendMessage = { ...message, values: templateValues(state.submittedText || {}, message.vars) };
    const template = { name: state.templateId, arattai: { id: state.templateId, type: "transaction", language: "en" } };
    const { group, people } = await recipientsFor(cfg, audience);
    const targets = group ? [{ label: "group", to: { groupId: group } }]
      : people.filter((p) => p.phone).map((p) => ({ label: p.email, to: { phone: p.phone } }));
    const skipped = people.filter((p) => !p.phone).map((p) => p.email);
    const results = await Promise.allSettled(targets.map((t) => cfg.provider.sendNotification({ to: t.to, message: sendMessage, template, logAs: false })));
    const failed = results.map((r, i) => (r.status === "rejected" ? { to: targets[i].label, error: r.reason?.message || String(r.reason) } : null)).filter(Boolean);
    const sent = targets.length - failed.length;
    const status = targets.length === 0 ? "skipped" : sent === 0 ? "failed" : failed.length || skipped.length ? "partial" : "sent";
    return { status, mode: cfg.provider.mode, sent, failed, skipped };
  } catch (err) {
    return { status: "failed", failed: [{ to: "all", error: err.message }], sent: 0, skipped: [] };
  }
}

/**
 * Admin-only, from Settings > Staff Notifications: who would get staff notifications
 * (and whose phone is missing). Works while notifications are switched off, so the setup
 * can be checked first. The test send is sendStaffNotificationTest (notify/triggers.js).
 */
const checkArattaiNotify = onCall(async (request) => {
  const access = await resolveAccess(request.auth);
  if (!access?.isAdmin) throw new HttpsError("permission-denied", "Only admins can check staff notifications.");
  const cfg = await loadNotifyConfig();
  const [admins, me] = await Promise.all([
    recipientsFor(cfg, { channel: true }),
    // An admin signed in without a verified email has no address to look a phone up by.
    access.email ? recipientsFor(cfg, { users: [access.email] }) : { people: [] },
  ]);
  return { enabled: cfg.enabled, mode: cfg.provider.mode, admins, me };
});

const rules = () => import("../shared/staffNotifyRules.mjs");

/**
 * Everyone who can be messaged, one row per person: every staff member who hasn't left (an
 * admin who left keeps their row: their own access is never removed for leaving), then every
 * app account with no staff record at all (it gets no number). Each row has the number the
 * server would use (the staff record's) and `staffId` when there is a staff record (where an
 * edit belongs). Admins first, then A-Z.
 */
async function listRecipients(cfg) {
  const db = admin.firestore();
  const [usersSnap, staffSnap, { notificationsFor, isAdminUser }, { personOf, staffIdFor, phoneOf, isLeft }] = await Promise.all([
    db.collection("allowed_users").get(), db.collection("staff").get(), rules(), import("../shared/person.mjs"),
  ]);
  const getsFor = (isAdmin) => notificationsFor({ isAdmin, groupId: cfg.groupId, enabled: cfg.enabled });
  const staffById = Object.fromEntries(staffSnap.docs.map((d) => [d.id, d.data()]));
  const accountsOf = {}; // staff id -> its accounts
  const loose = []; // accounts with no staff record
  usersSnap.docs.forEach((d) => {
    const account = d.data();
    const person = personOf({ accountId: d.id, account, staffById });
    if (person) (accountsOf[person.staffId] = accountsOf[person.staffId] || []).push({ id: d.id, data: account });
    else if (!staffIdFor({ accountId: d.id, account, staffById })) loose.push({ id: d.id, data: account });
  });
  const emailOf = (id, data) => String(data.email || (id.includes("@") ? id : "")).trim().toLowerCase();
  const rows = [];
  for (const [staffId, sd] of Object.entries(staffById)) {
    const accounts = accountsOf[staffId] || [];
    if (isLeft(sd) && !accounts.length) continue;
    const isAdmin = accounts.some((a) => isAdminUser(a.data));
    const main = accounts.find((a) => emailOf(a.id, a.data)) || accounts[0];
    const phone = arattaiPhone(phoneOf(sd));
    rows.push({
      email: (main && emailOf(main.id, main.data)) || String(sd.email || "").trim().toLowerCase(),
      name: String(sd.name || main?.data.displayName || "").trim(),
      role: String(main?.data.role || (isAdmin ? "admin" : "staff")),
      isAdmin,
      phone,
      phoneSource: phone ? "staff record" : null,
      staffId,
      gets: getsFor(isAdmin),
    });
  }
  const seen = new Set();
  for (const { id, data } of loose) {
    const email = emailOf(id, data);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    const isAdmin = isAdminUser(data);
    rows.push({
      email,
      name: String(data.displayName || data.name || "").trim(),
      role: String(data.role || (isAdmin ? "admin" : "staff")),
      isAdmin,
      phone: null,
      phoneSource: null,
      staffId: null,
      gets: getsFor(isAdmin),
    });
  }
  rows.sort((a, b) => (b.isAdmin - a.isAdmin) || (a.name || a.email).localeCompare(b.name || b.email, undefined, { sensitivity: "base" }));
  return rows;
}

/** Admin-only: the lists in Settings > Staff Notifications and Settings > Staff phone numbers. */
const listStaffNotificationRecipients = onCall(async (request) => {
  const access = await resolveAccess(request.auth);
  if (!access?.isAdmin) throw new HttpsError("permission-denied", "Only admins can see staff notification recipients.");
  const cfg = await loadNotifyConfig();
  return { recipients: await listRecipients(cfg), mode: cfg.provider.mode };
});

module.exports = { listStaffNotificationRecipients, listRecipients, resolvePhone, loadNotifyConfig, recipientsFor, sendArattaiNotification, checkArattaiNotify };
