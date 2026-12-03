import { describe, it, expect } from 'vitest';
import { buildRequirements, componentKey, allocatePayment, feeStanding, reconcilePlan, ledgerTotals } from '../../../functions/src/shared/feeAllocation.mjs';
import { billingSchedule } from '../../../functions/src/shared/enrollment.mjs';

/**
 * How payments are split across a student's fee lines. Shared by the dues engine
 * (componentPayments) and the logPayment callable (each payment's breakdown).
 */
const SEPT = new Date(2026, 8, 21);
const plan = (extra = {}) => ({
  startMonth: 5, billingCycle: 12, academicStartYear: 2026,
  components: [
    { uid: 'adm', name: 'Admission', amount: 5000, frequency: 'onetime' },
    { uid: 'tui', name: 'Tuition', amount: 1000, frequency: 'monthly' },
  ],
  componentPayments: {}, paid: 0, discounted: 0,
  ...extra,
});
const sched = (p, student = {}) => billingSchedule(p, student, SEPT);

describe('componentKey', () => {
  it('year-prefixes plans with academicStartYear, as componentPayments stores them', () => {
    const [adm, june] = buildRequirements(plan());
    expect(componentKey(adm, plan())).toBe('2026-adm');
    expect(componentKey(june, plan())).toBe('2026-tui-June');
  });

  it('leaves plans saved before academicStartYear unprefixed', () => {
    // The ledger screen used to prefix these too, so such plans never showed paid.
    const legacy = plan({ academicStartYear: undefined });
    const [, june] = buildRequirements(legacy);
    expect(componentKey(june, legacy)).toBe('tui-June');
  });
});

describe('buildRequirements', () => {
  it('takes structural discounts off the first lines first', () => {
    const p = plan({ components: [...plan().components, { uid: 'sib', name: 'Sibling', amount: -5500, frequency: 'onetime' }] });
    const reqs = buildRequirements(p);
    expect(reqs[0].effectiveAmount).toBe(0);      // admission fully covered
    expect(reqs[1].effectiveAmount).toBe(500);    // June half covered
    expect(reqs[2].effectiveAmount).toBe(1000);
    expect(reqs).toHaveLength(13);
  });
});

describe('allocatePayment', () => {
  it('pays overdue lines first, in order', () => {
    const p = plan();
    const { breakdown } = allocatePayment({ plan: p, schedule: sched(p), amount: 6500 });
    expect(breakdown).toEqual({ '2026-adm': 5000, '2026-tui-June': 1000, '2026-tui-July': 500 });
  });

  it('continues into later months once nothing is overdue, and keeps the rest unallocated', () => {
    // Admission + June..September already paid; 3 more months then leftover.
    const paid = { '2026-adm': 5000, '2026-tui-June': 1000, '2026-tui-July': 1000, '2026-tui-August': 1000, '2026-tui-September': 1000 };
    const p = plan({ componentPayments: paid, paid: 9000 });
    const { breakdown, breakdownNames } = allocatePayment({ plan: p, schedule: sched(p), amount: 2500 });
    expect(breakdown).toEqual({ '2026-tui-October': 1000, '2026-tui-November': 1000, '2026-tui-December': 500 });
    expect(breakdownNames['2026-tui-October']).toBe('Tuition');

    const all = allocatePayment({ plan: p, schedule: sched(p), amount: 8500 });
    expect(all.breakdown.Unallocated).toBe(500);
  });

  it('never parks an advance on months a leaver will not be billed for', () => {
    const paid = { '2026-adm': 5000, '2026-tui-June': 1000, '2026-tui-July': 1000 };
    const p = plan({ componentPayments: paid, paid: 7000 });
    const leaver = { enrollmentStatus: 'discontinued', discontinuation: { effectiveDate: '2026-07-20' } };
    const { breakdown } = allocatePayment({ plan: p, schedule: sched(p, leaver), amount: 1000 });
    expect(breakdown).toEqual({ Unallocated: 1000 });
  });

  it('honours the ticked dues checklist, and ignores keys that are not overdue', () => {
    const p = plan();
    const { breakdown } = allocatePayment({
      plan: p, schedule: sched(p), amount: 3000,
      selectedKeys: ['2026-tui-August', '2026-tui-December', '2026-tui-June'],
    });
    // December isn't due yet, so it can't be ticked; the rest goes unallocated.
    expect(breakdown).toEqual({ '2026-tui-August': 1000, '2026-tui-June': 1000, Unallocated: 1000 });
  });

  it('allocates against what is still outstanding on a part-paid line', () => {
    const p = plan({ componentPayments: { '2026-adm': 4000 }, paid: 4000 });
    const { breakdown } = allocatePayment({ plan: p, schedule: sched(p), amount: 1500 });
    expect(breakdown).toEqual({ '2026-adm': 1000, '2026-tui-June': 500 });
  });
});

/**
 * Characterization fixtures. SCREEN pins what the ledger screen showed and SERVER what
 * the dues engine stored before feeStanding existed (the engine side is checked against
 * the real reconcileStudent in functions/src/fees/triggers.test.js). The screen read
 * the plan with paid/discounted/componentPayments as the engine stored them.
 */
import { FIXTURES, NOW } from '../../../functions/src/shared/fixtures/feeStanding.mjs';
import SCREEN from '../../../functions/src/shared/fixtures/feeStanding.screen.golden.json';
import SERVER from '../../../functions/src/shared/fixtures/feeStanding.server.golden.json';

const screenPlan = (name) => ({ ...FIXTURES[name].plan, ...SERVER[name].plan });
const pickedKeys = (name) => SCREEN[name].overdueItems.slice(-2).map(o => o.targetKey).reverse();

describe('allocatePayment on the characterization fixtures', () => {
  it("splits concessions and corrections as the screen's own allocateFunds did", () => {
    for (const name of Object.keys(FIXTURES)) {
      const p = screenPlan(name);
      const schedule = billingSchedule(p, FIXTURES[name].student, NOW);
      expect(allocatePayment({ plan: p, schedule, amount: 500 }), name).toEqual(SCREEN[name].alloc.auto500);
      expect(allocatePayment({ plan: p, schedule, amount: 20000 }), name).toEqual(SCREEN[name].alloc.auto20000);
      expect(allocatePayment({ plan: p, schedule, amount: 800, selectedKeys: pickedKeys(name) }), name).toEqual(SCREEN[name].alloc.picked);
    }
  });
});

/**
 * feeStanding is the one place a student's standing is worked out. Fed the plan as the
 * dues engine stored it, it must give exactly what the screen showed and what the
 * engine stored before it existed (the two golden files above).
 */
const standingAsScreen = (name) => {
  const s = feeStanding(screenPlan(name), FIXTURES[name].student, NOW);
  return {
    figures: {
      realizedToDate: s.paid, expectedToDate: s.expectedToDate, adjustedExpectedToDate: s.adjustedExpectedToDate,
      dueNow: s.dueNow, netBalanceToDate: s.balanceToDate, concessionTotal: s.concessionTotal,
      annualBaseFee: s.annualBaseFee, annualNetFee: s.annualNetFee, annualRemaining: s.annualRemaining, settlementBalance: s.settlementBalance,
    },
    standingStatus: s.dueNow > 0 ? `DUE: ${s.dueNow}` : s.aheadBy > 0 ? `AHEAD: ${s.aheadBy}` : 'CLEAR',
    oneTimeStatus: s.oneTimePaid ? 'covered' : 'pending',
    oneTimeCount: s.requirements.filter(r => r.frequency !== 'monthly').length,
    months: s.timeline.map(m => m.month),
    monthStatuses: s.timeline.map(m => m.status),
    targetRelativeIdx: s.statusMonth.idx,
    currentStatus: s.statusMonth.status,
    overdueItems: s.overdue.map(({ name, detail, due, targetKey }) => ({ name, detail, due, targetKey })),
  };
};

describe('feeStanding', () => {
  for (const name of Object.keys(FIXTURES)) {
    it(`${name}: matches what the ledger screen showed`, () => {
      const pinned = { ...SCREEN[name] };
      delete pinned.alloc;
      expect(standingAsScreen(name)).toEqual(pinned);
    });

    it(`${name}: matches what the dues engine stored`, () => {
      const { plan, student, transactions } = FIXTURES[name];
      const engine = reconcilePlan(plan, transactions, student, NOW);
      expect(engine).toEqual(SERVER[name].plan);
      const s = feeStanding({ ...plan, ...engine }, student, NOW);
      expect({
        status: s.status,
        enrollmentStatus: s.enrollmentStatus,
        installmentsBilled: s.installmentsBilled,
        dueNow: s.dueNow,
        aheadBy: s.aheadBy,
        totalPaid: s.paid,
        totalDiscounted: s.discounted,
        annualRemaining: s.annualRemaining,
        annualNetFee: s.annualNetFee,
        expectedToDate: s.adjustedExpectedToDate,
      }).toEqual(SERVER[name].summary);
    });
  }

  it('a voided concession leaves totals, allocation and dues exactly as if it never existed', () => {
    const withVoided = FIXTURES.voidedConcession;
    const without = FIXTURES.partPayment;
    const a = reconcilePlan(withVoided.plan, withVoided.transactions, withVoided.student, NOW);
    const b = reconcilePlan(without.plan, without.transactions, without.student, NOW);
    expect(a).toEqual(b);
    const sa = feeStanding({ ...withVoided.plan, ...a }, withVoided.student, NOW);
    const sb = feeStanding({ ...without.plan, ...b }, without.student, NOW);
    expect([sa.dueNow, sa.aheadBy, sa.annualRemaining, sa.concessionTotal, sa.overdue.length])
      .toEqual([sb.dueNow, sb.aheadBy, sb.annualRemaining, sb.concessionTotal, sb.overdue.length]);
  });

  it('reads a missing plan as unconfigured', () => {
    const s = feeStanding(undefined, {}, NOW);
    expect(s.status).toBe('unconfigured');
    expect(s.dueNow).toBe(0);
    expect(s.timeline.every(m => m.status === 'excluded')).toBe(true);
  });

  it('marks a line paid once its stored payments cover it', () => {
    const s = feeStanding(screenPlan('partPayment'), {}, NOW);
    const [adm, june, july] = s.requirements;
    expect([s.isPaid(adm), s.isPaid(june), s.isPaid(july)]).toEqual([true, true, false]);
  });
});

describe('ledgerTotals', () => {
  it('skips voided originals and plain reversals, and splits cash from concessions', () => {
    expect(ledgerTotals([
      { amount: 1000, type: 'incoming' },
      { amount: 400, type: 'incoming', isVoided: true },
      { amount: -400, type: 'void', category: 'General Fees' },
      { amount: 250, type: 'discount' },
      { type: 'incoming' },
    ])).toEqual({ paid: 1000, discounted: 250 });
  });

  it('nets a voided concession and its reversal to zero, as it does a voided payment', () => {
    expect(ledgerTotals([
      { amount: 1000, type: 'incoming' },
      { amount: 300, type: 'discount', category: 'Discount', isVoided: true },
      { amount: -300, type: 'void', category: 'Discount', method: 'Concession' },
      { amount: 200, type: 'discount', category: 'Fee Concession', isVoided: true },
      { amount: -200, type: 'void', category: 'Fee Concession' },
    ])).toEqual({ paid: 1000, discounted: 0 });
  });
});
