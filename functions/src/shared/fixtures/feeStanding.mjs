/**
 * Fee-standing fixtures, shared by the ledger-screen tests (frontend/src/utils/
 * feeAllocation.test.js) and the dues-engine tests (functions/src/fees/triggers.test.js).
 * "Now" is 21 Sept 2026 throughout: June to September of the 2026 plan year are billed.
 */
export const NOW = new Date(2026, 8, 21, 10, 0, 0);

const ADM = { uid: 'adm', name: 'Admission', amount: 5000, baseAmount: 5000, frequency: 'onetime' };
const TUI = { uid: 'tui', name: 'Tuition', amount: 1000, baseAmount: 1000, frequency: 'monthly' };

const basePlan = (extra = {}) => ({
  startMonth: 5, billingCycle: 12, academicStartYear: 2026,
  components: [ADM, TUI],
  ...extra,
});

const pay = (id, amount, extra = {}) => ({ id, amount, type: 'incoming', method: 'Cash', category: 'General Fees', ...extra });
const concession = (id, amount, extra = {}) => ({ id, amount, type: 'discount', method: 'Concession', category: 'Discount', ...extra });

/**
 * Each fixture: a plan as configured (no engine fields), the student record, and the
 * transactions. The engine (reconcileStudent) turns transactions into paid/discounted/
 * componentPayments; the ledger screen reads those back off the plan.
 */
export const FIXTURES = {
  partPayment: {
    plan: basePlan(),
    student: { name: 'Part Payer' },
    transactions: [pay('p1', 5000), pay('p2', 1500)],
  },
  noAcademicStartYear: {
    plan: basePlan({ academicStartYear: undefined }),
    student: { name: 'Legacy Plan' },
    transactions: [pay('p1', 9000)],
  },
  negativeOneTimeDiscount: {
    plan: basePlan({
      components: [
        ADM,
        { uid: 'tui', name: 'Tuition', amount: 1000, baseAmount: 1200, frequency: 'monthly' },
        { uid: 'sib', name: 'Sibling discount', amount: -6000, baseAmount: -6000, frequency: 'onetime' },
      ],
    }),
    student: { name: 'Sibling' },
    transactions: [pay('p1', 2000), concession('c1', 500)],
  },
  overpaidAhead: {
    plan: basePlan(),
    student: { name: 'Ahead' },
    transactions: [pay('p1', 12000)],
  },
  discontinued: {
    plan: basePlan(),
    student: {
      name: 'Left In July',
      enrollmentStatus: 'discontinued',
      discontinuation: { effectiveDate: '2026-07-15', reason: 'Moved' },
    },
    transactions: [pay('p1', 8000)],
  },
  discontinuedExitAhead: {
    plan: basePlan(),
    student: {
      name: 'Leaving In November',
      enrollmentStatus: 'discontinued',
      discontinuation: { effectiveDate: '2026-11-10' },
    },
    transactions: [pay('p1', 6000)],
  },
  reEnrolled: {
    plan: basePlan(),
    student: {
      name: 'Back In August',
      discontinuationHistory: [{ effectiveDate: '2026-06-20', reEnrolledOn: '2026-08-05' }],
    },
    transactions: [pay('p1', 7000)],
  },
  // partPayment plus a concession that was then voided: must stand exactly as partPayment.
  voidedConcession: {
    plan: basePlan(),
    student: { name: 'Voided Concession' },
    transactions: [
      pay('p1', 5000), pay('p2', 1500),
      concession('c1', 700, { isVoided: true, breakdown: { '2026-tui-July': 500, '2026-tui-August': 200 } }),
      { id: 'v1', amount: -700, type: 'void', voidRefId: 'c1', category: 'Discount', method: 'Concession', breakdown: { '2026-tui-July': -500, '2026-tui-August': -200 } },
    ],
  },
  voidsAndLegacyRows: {
    plan: basePlan(),
    student: { name: 'Voids' },
    transactions: [
      pay('p1', 3000, { isVoided: true }),
      { id: 'v1', amount: -3000, type: 'void', voidRefId: 'p1', category: 'General Fees', method: 'Cash' },
      pay('p2', 4000),
      concession('c1', 700, { isVoided: true }),
      { id: 'v2', amount: -700, type: 'void', voidRefId: 'c1', category: 'Discount', method: 'Concession' },
      // A row from before `type` existed, recorded as a concession by method.
      { id: 'old', amount: 300, method: 'Concession', category: 'General Fees' },
    ],
  },
  shortCycle: {
    plan: basePlan({ billingCycle: 10 }),
    student: { name: 'Ten Months' },
    transactions: [pay('p1', 9000)],
  },
  unconfigured: {
    plan: { components: [], billingCycle: 12, startMonth: 5 },
    student: { name: 'No Plan' },
    transactions: [pay('p1', 1000)],
  },
};
