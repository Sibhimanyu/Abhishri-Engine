// Teacher sign-in with a one-time code on Arattai. Pure logic with injected dependencies
// (store, clock, random, sender) so it is tested without Firebase; the callables that wire
// it up are in ./teacherSignIn.js.
const crypto = require("crypto");

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_GAP_MS = 30 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_CODES_PER_HOUR = 3;
const MAX_ATTEMPTS = 5;
const MIN_RESPONSE_MS = 1500;

// One copy of the rule, shared with the rest of the Arattai code.
const { normalizePhone } = require("../arattai/provider");
const {canSignInWithArattai} = require("./staffAccess");

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

function createTeacherSignIn({ store, clock, random, sender, log = () => {} }) {
  const phoneKey = (phone) => sha256(`phone:${phone}`);
  const codeHash = (code, salt) => sha256(`${salt}:${code}`);

  // Staff the admin switched on who haven't left, and are never admins or PRO (those stay
  // email-only).
  const parentChildCount = async (phone) => (phone.length >= 10 && store.childCountForPhone ? store.childCountForPhone(phone) : 0);

  async function eligibleStaff(phone) {
    if (phone.length < 10) return null;
    const staff = await store.findStaffByPhone(phone);
    if (!canSignInWithArattai(staff)) return null;
    if (staff.email) {
      const access = await store.roleForEmail(String(staff.email).toLowerCase());
      const {isEmailOnlyAccess} = await import("../shared/signInRules.mjs");
      if (isEmailOnlyAccess(access)) return null;
    }
    return staff;
  }

  /**
   * Always { ok: true }, whether or not the number can sign in (no way to probe who can).
   * It also always takes at least MIN_RESPONSE_MS, so the extra time a real send takes
   * doesn't tell an allowed number from any other.
   */
  async function requestCode(rawPhone) {
    const started = clock.now();
    const result = await issueCode(rawPhone);
    const left = MIN_RESPONSE_MS - (clock.now() - started);
    if (left > 0) await clock.sleep(left);
    return result;
  }

  async function issueCode(rawPhone) {
    const generic = { ok: true };
    const phone = normalizePhone(rawPhone);
    // Staff the admin switched on, or a parent on a student record: anyone whoIsThis can place.
    // Everyone else gets the same answer and no code.
    if (!(await eligibleStaff(phone)) && !(await parentChildCount(phone))) return generic;

    const key = phoneKey(phone);
    const now = clock.now();
    const existing = await store.getCode(key);
    const recent = (existing?.sentAt || []).filter((t) => now - t < HOUR_MS);
    if (recent.length && now - Math.max(...recent) < RESEND_GAP_MS) return generic;
    if (recent.length >= MAX_CODES_PER_HOUR) return generic;

    const code = random.code();
    const salt = random.salt();
    await store.setCode(key, { hash: codeHash(code, salt), salt, expiresAt: now + CODE_TTL_MS, attempts: 0, sentAt: [...recent, now] });
    try {
      await sender.send({ phone, code });
    } catch (err) {
      log("Teacher sign-in: couldn't send the code", err?.message || String(err));
    }
    return generic;
  }

  /**
   * { ok: true, uid, name, claims } for the right code, otherwise { ok: false, reason }.
   * Every failure before the code is proven is the same "invalid", so nothing leaks about
   * which numbers can sign in. "disabled" is only said to someone who held a valid code.
   */
  async function verifyCode(rawPhone, rawCode) {
    const invalid = { ok: false, reason: "invalid" };
    const phone = normalizePhone(rawPhone);
    const code = String(rawCode || "").trim();
    if (!/^\d{6}$/.test(code) || phone.length < 10) return invalid;

    const key = phoneKey(phone);
    // Counts this guess atomically before looking at it, so parallel guesses can't beat the limit.
    const rec = await store.takeAttempt(key, MAX_ATTEMPTS);
    if (!rec) return invalid;
    if (clock.now() > rec.expiresAt) {
      await store.deleteCode(key);
      return invalid;
    }
    const a = Buffer.from(codeHash(code, rec.salt), "hex");
    const b = Buffer.from(rec.hash, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return invalid;

    await store.deleteCode(key); // single use
    const who = await whoIsThis(phone);
    if (who.kind === "staff") return who.staff;
    if (who.kind === "parent") return { ok: true, parent: true, phone };
    return { ok: false, reason: who.kind === "disabled" ? "disabled" : "invalid" };
  }

  /**
   * The number is already proven (a correct code, or Arattai itself sharing it with the mini
   * app). Checks it is an allowed staff member, whose account isn't switched off, and makes
   * or refreshes allowed_users/teacher_<staffId>. { ok: true, uid, name, claims } or
   * { ok: false, reason: "invalid" | "disabled" }. One copy of the rule for both ways in.
   * `extraClaims` is merged into the token claims (the mini app adds { source: "miniapp" }).
   */
  async function admit(phone, extraClaims = {}) {
    const staff = await eligibleStaff(phone);
    if (!staff) return { ok: false, reason: "invalid" };

    const uid = `teacher_${staff.id}`;
    const account = await store.getAccount(uid);
    if (account && (account.disabled === true || account.revoked === true)) return { ok: false, reason: "disabled" };
    // Teacher or staff only: an account an admin turned into anything else is refused.
    if (account && account.role !== "teacher" && account.role !== "staff") return { ok: false, reason: "invalid" };
    const {arattaiRoleFor} = await import("../shared/signInRules.mjs");
    await store.upsertAccount(uid, { role: arattaiRoleFor(staff), name: staff.name || "", staffId: staff.id, phone, via: "arattai" });
    return { ok: true, uid, name: staff.name || "", claims: { via: "arattai-teacher", staffId: staff.id, ...extraClaims } };
  }

  /**
   * THE decision about a phone number that is already proven (a correct code on the website,
   * or Arattai sharing it with the mini app): who is this? One answer, one place, used by both.
   *   { kind: "staff", staff }   admit() passes; `staff` is its { ok: true, uid, name, claims }
   *   { kind: "parent", childCount }   the number is on a student record with portal access
   *                              (the same check getParentPortal makes, via childrenFor)
   *   { kind: "disabled" }       staff whose sign-in an admin switched off (and no parent match)
   *   { kind: "none" }
   * Staff wins when a number is both.
   */
  async function whoIsThis(phone, extraClaims = {}) {
    const staff = await admit(phone, extraClaims);
    if (staff.ok) return { kind: "staff", staff };
    const childCount = await parentChildCount(phone);
    if (childCount > 0) return { kind: "parent", childCount };
    return { kind: staff.reason === "disabled" ? "disabled" : "none" };
  }

  return { requestCode, verifyCode, admit, whoIsThis };
}

module.exports = { createTeacherSignIn, normalizePhone, CODE_TTL_MS, RESEND_GAP_MS, MAX_CODES_PER_HOUR, MAX_ATTEMPTS };
