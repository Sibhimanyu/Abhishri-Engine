/**
 * How a fee plan turns into line items ("requirements"), what each line item is keyed
 * by, and how a payment is split across them.
 *
 * Shared by the dues engine (reconcileStudent in functions/src/fees/triggers.js, which
 * writes plan_details.componentPayments and financialSummary), the logPayment callable
 * (which writes each payment's breakdown) and the ledger screen (feeStanding). Before this module the dues engine built requirements in one
 * place and the ledger screen split payments in another, and for plans saved without
 * academicStartYear the two used different keys, so such plans never showed a month as
 * paid. Same shared-ESM arrangement as feeTx.mjs and enrollment.mjs.
 */

import { classifyIncomeTx } from './feeTx.mjs';
import { billingSchedule, isDiscontinued } from './enrollment.mjs';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const isMonthly = (c) => (c.frequency || '').toLowerCase() === 'monthly';

/**
 * Every line item a plan charges over one billing cycle, with structural (negative
 * one-time) discounts already taken off, first line first.
 *   { uid, name, baseAmount, amount, effectiveAmount, frequency: 'onetime'|'monthly', month, relativeIdx }
 */
export function buildRequirements(plan) {
  const f = plan || {};
  const components = f.components || [];
  const startMonth = f.startMonth !== undefined ? f.startMonth : 5;
  const reqs = [];
  components.filter(c => !isMonthly(c) && c.amount >= 0).forEach(c => {
    reqs.push({ uid: c.uid, name: c.name, baseAmount: c.baseAmount !== undefined ? c.baseAmount : c.amount, amount: c.amount, frequency: 'onetime', month: null });
  });
  for (let i = 0; i < (f.billingCycle || 12); i++) {
    const month = MONTHS[(startMonth + i) % 12];
    components.filter(isMonthly).forEach(c => {
      reqs.push({ uid: c.uid, name: c.name, baseAmount: c.baseAmount !== undefined ? c.baseAmount : c.amount, amount: c.amount, frequency: 'monthly', month, relativeIdx: i });
    });
  }
  let remainingDiscount = components.filter(c => !isMonthly(c) && c.amount < 0).reduce((acc, c) => acc + Math.abs(c.amount), 0);
  return reqs.map(r => {
    const deduction = Math.min(r.amount, remainingDiscount);
    remainingDiscount -= deduction;
    return { ...r, effectiveAmount: r.amount - deduction };
  });
}

/**
 * The key a line item's payments are stored under in componentPayments and breakdown.
 * Plans with academicStartYear are year-prefixed ('2026-tuition-June'); plans saved
 * before that field existed are not ('tuition-June'). This is the dues engine's
 * convention, and it is the one that is actually stored.
 */
export function componentKey(req, plan) {
  const f = plan || {};
  const prefix = f.academicStartYear !== undefined ? `${f.academicStartYear}-` : '';
  const id = req.uid || req.name;
  return req.month ? `${prefix}${id}-${req.month}` : `${prefix}${id}`;
}

/** One-time items are always expected; monthly ones only when `isDue(relativeIdx)`. */
const expected = (r, schedule) => r.frequency !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx));

/**
 * Split a payment across a student's line items, for the payment's `breakdown` (what
 * the receipt shows). Mirrors the ledger screen's long-standing allocateFunds:
 *   - with `selectedKeys` (the "pending dues" checklist), only those overdue items, in
 *     the order ticked
 *   - otherwise overdue items first (only when something is actually due), then items
 *     billed later in the year, skipping months that will never be billed
 *   - whatever is left over is 'Unallocated'
 * Allocation is against componentPayments as the dues engine last wrote it.
 *
 * `schedule` is billingSchedule(plan, student, now) from enrollment.mjs.
 */
export function allocatePayment({ plan, schedule, amount, selectedKeys = [] }) {
  const f = plan || {};
  const paid = f.componentPayments || {};
  const reqs = buildRequirements(f);
  const breakdown = {};
  const breakdownNames = {};
  let remaining = amount;

  const outstanding = (r) => r.effectiveAmount - (paid[componentKey(r, f)] || 0);
  const give = (r) => {
    const due = outstanding(r);
    if (remaining <= 0 || due <= 0) return;
    const key = componentKey(r, f);
    const take = Math.min(remaining, due);
    breakdown[key] = (breakdown[key] || 0) + take;
    breakdownNames[key] = r.name;
    remaining -= take;
  };

  const expectedToDate = reqs.filter(r => expected(r, schedule)).reduce((a, r) => a + r.effectiveAmount, 0);
  const duesNow = expectedToDate - (f.paid || 0) - (f.discounted || 0);

  if (selectedKeys.length > 0) {
    // Only items the ledger lists as overdue can be ticked.
    const overdue = new Map(duesNow > 0
      ? reqs.filter(r => expected(r, schedule) && outstanding(r) > 0).map(r => [componentKey(r, f), r])
      : []);
    selectedKeys.forEach(k => { if (overdue.has(k)) give(overdue.get(k)); });
  } else {
    if (duesNow > 0) reqs.filter(r => expected(r, schedule)).forEach(give);
    reqs.filter(r => !expected(r, schedule))
      // Advance payments only go to months that will actually be billed.
      .filter(r => r.relativeIdx === undefined || schedule.isChargeable(r.relativeIdx))
      .forEach(give);
  }

  if (remaining > 0) {
    breakdown.Unallocated = remaining;
    breakdownNames.Unallocated = 'Unallocated Funds';
  }
  return { breakdown, breakdownNames };
}

/**
 * Cash paid and concessions granted, from a student's transactions, as the dues engine
 * counts them. A voided original and every reversal ('void' rows) are skipped, so a voided
 * payment or concession leaves the totals as if it never existed.
 */
export function ledgerTotals(transactions) {
  let paid = 0;
  let discounted = 0;
  (transactions || []).forEach(tx => {
    // A voided original is skipped, so its reversal must be too, whatever it reversed: a
    // concession's reversal is classified as a (negative) concession for the cash reports,
    // which also count the voided original, but here it would be subtracted a second time.
    if (tx.isVoided || tx.type === 'void') return;
    const kind = classifyIncomeTx(tx);
    if (kind === 'discount') discounted += (tx.amount || 0);
    else paid += (tx.amount || 0);
  });
  return { paid, discounted };
}

const isChargeableLine = (r, schedule) => r.frequency !== 'monthly' || (r.relativeIdx !== undefined && schedule.isChargeable(r.relativeIdx));

/**
 * What the dues engine stores on plan_details: the totals, and cash plus concessions
 * spread over the chargeable lines in order (componentPayments). Only chargeable lines
 * take money: what a leaver paid beyond their exit month shows as aheadBy (a refund)
 * rather than being parked against months they will never attend.
 */
export function reconcilePlan(plan, transactions, student, now = new Date()) {
  const f = plan || {};
  const { paid, discounted } = ledgerTotals(transactions);
  const schedule = billingSchedule(f, student || {}, now);
  const chargeable = buildRequirements(f).filter(r => isChargeableLine(r, schedule));
  const componentPayments = {};
  let remaining = paid + discounted;
  chargeable.forEach(r => {
    if (remaining <= 0) return;
    const take = Math.min(remaining, r.effectiveAmount);
    if (take > 0) {
      componentPayments[componentKey(r, f)] = take;
      remaining -= take;
    }
  });
  const total = chargeable.reduce((a, r) => a + r.effectiveAmount, 0);
  return { paid, discounted, componentPayments, total };
}

/**
 * A student's standing: what is billed, owed, ahead, and which lines and months are
 * covered. Reads the plan as the dues engine stored it (paid, discounted,
 * componentPayments); the engine itself calls this with the plan it is about to store
 * (see reconcilePlan), so the ledger screen and financialSummary cannot disagree.
 *
 *   requirements            every line (buildRequirements) plus appliedDiscount (the
 *                           share of a negative one-time component) and
 *                           structuralDiscount (baseAmount - amount)
 *   expectedToDate          lines billed as of `now`
 *   adjustedExpectedToDate  the same less concessions, never below 0 (what
 *                           financialSummary.expectedToDate stores)
 *   dueNow / aheadBy        owed now / paid beyond what is billed now
 *   balanceToDate           paid - adjustedExpectedToDate (negative when owing)
 *   annualNetFee            every chargeable line: the full cycle, or through the exit
 *                           month for a leaver (the final settlement)
 *   annualRemaining         still to pay of that, never below 0
 *   settlementBalance       paid - (annualNetFee - concessions); positive = refund due
 *   concessionTotal         concessions + structural + negative one-time discounts
 *   status                  'unconfigured' | 'ahead' | 'arrears' | 'clear'
 *   overdue[]               billed lines not yet covered (only when dueNow > 0):
 *                           { name, detail, due, targetKey, req }
 *   timeline                twelve months from the plan's start month:
 *                           { month, status: 'covered'|'pending'|'upcoming'|'excluded' }
 *   statusMonth             the month a status card speaks for: the first pending one,
 *                           else the latest billed: { idx, month, status }
 */
export function feeStanding(plan, student, now = new Date()) {
  const f = plan || {};
  const components = f.components || [];
  const stored = f.componentPayments || {};
  const paid = f.paid || 0;
  const discounted = f.discounted || 0;
  const startMonth = f.startMonth !== undefined ? f.startMonth : 5;
  const schedule = billingSchedule(f, student || {}, now);

  const requirements = buildRequirements(f).map(r => ({
    ...r,
    appliedDiscount: r.amount - r.effectiveAmount,
    structuralDiscount: Math.max(0, r.baseAmount - r.amount),
  }));
  const keyOf = (r) => componentKey(r, f);
  const isPaid = (r) => !r || r.effectiveAmount <= 0 || (stored[keyOf(r)] || 0) >= r.effectiveAmount;
  const sum = (rs, field) => rs.reduce((a, r) => a + r[field], 0);

  const billed = requirements.filter(r => expected(r, schedule));
  const chargeable = requirements.filter(r => isChargeableLine(r, schedule));

  const expectedToDate = sum(billed, 'effectiveAmount');
  const adjustedExpectedToDate = Math.max(0, expectedToDate - discounted);
  const dueNow = Math.max(0, adjustedExpectedToDate - paid);
  const balanceToDate = paid - adjustedExpectedToDate;
  const aheadBy = Math.max(0, balanceToDate);
  const annualBaseFee = sum(chargeable, 'baseAmount');
  const annualNetFee = sum(chargeable, 'effectiveAmount');
  const annualAdjustedExpected = Math.max(0, annualNetFee - discounted);
  const annualRemaining = Math.max(0, annualAdjustedExpected - paid);
  const settlementBalance = paid - annualAdjustedExpected;
  const concessionTotal = discounted + sum(requirements, 'structuralDiscount') + sum(requirements, 'appliedDiscount');

  let status = 'clear';
  if (dueNow > 0) status = 'arrears';
  if (aheadBy > 0) status = 'ahead';
  if (components.length === 0) status = 'unconfigured';

  const overdue = dueNow > 0
    ? billed.filter(r => !isPaid(r)).map(r => ({
      name: r.name, detail: r.month, due: r.effectiveAmount - (stored[keyOf(r)] || 0), targetKey: keyOf(r), req: r,
    }))
    : [];

  const monthStatus = (month) => {
    const reqs = requirements.filter(r => r.month === month);
    if (reqs.length === 0) return 'excluded';
    if (reqs.every(isPaid)) return 'covered';
    const idx = reqs[0].relativeIdx;
    // Months never billed (past the exit month, or while away) are "not applicable".
    if (idx !== undefined && !schedule.isChargeable(idx)) return 'excluded';
    if (idx !== undefined && !schedule.isDue(idx)) return 'upcoming';
    return 'pending';
  };
  const timeline = [];
  for (let i = 0; i < 12; i++) {
    const month = MONTHS[(startMonth + i) % 12];
    timeline.push({ month, status: monthStatus(month) });
  }
  const firstPending = timeline.findIndex(m => m.status === 'pending');
  const statusIdx = firstPending >= 0 ? firstPending : schedule.lastDueIndex;

  return {
    schedule,
    requirements,
    isPaid,
    paid,
    discounted,
    expectedToDate,
    adjustedExpectedToDate,
    dueNow,
    aheadBy,
    balanceToDate,
    annualBaseFee,
    annualNetFee,
    annualRemaining,
    settlementBalance,
    concessionTotal,
    status,
    enrollmentStatus: isDiscontinued(student) ? 'discontinued' : 'active',
    installmentsBilled: schedule.due.length,
    overdue,
    oneTimePaid: requirements.filter(r => r.frequency !== 'monthly').every(isPaid),
    hasOneTimeLines: requirements.some(r => r.frequency !== 'monthly'),
    timeline,
    statusMonth: { idx: statusIdx, month: MONTHS[(startMonth + statusIdx) % 12], status: timeline[statusIdx] && timeline[statusIdx].status },
  };
}
