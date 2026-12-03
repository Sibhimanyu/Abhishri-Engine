/**
 * TEMPORARY: a verbatim copy of the ledger screen's money maths as it stood before
 * feeStanding (StudentLedgerView.jsx :279-447 and allocateFunds :626-693), lifted out of
 * the component so its outputs can be pinned. Only the characterization tests use it;
 * it is deleted once the screen calls feeStanding.
 */
import { componentKey } from '../../../../functions/src/shared/feeAllocation.mjs';
import { billingSchedule } from '../../../../functions/src/shared/enrollment.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function legacyLedgerScreen(fees, student, now) {
  const keyOf = (r) => componentKey(r, fees || {});

  const isRequirementPaid = (r, paymentsDict) => {
    if (!r || r.effectiveAmount <= 0) return true;
    const paid = paymentsDict[keyOf(r)] || 0;
    return paid >= r.effectiveAmount;
  };

  const f = fees || {};
  const components = f.components || [];
  const compPayments = f.componentPayments || {};
  const startMonth = f.startMonth !== undefined ? f.startMonth : 5;

  const effectiveRequirements = (() => {
    const allReqs = [];
    components.filter(c => (c.frequency || '').toLowerCase() !== 'monthly' && c.amount >= 0).forEach(c => {
      allReqs.push({ uid: c.uid, key: c.uid || c.name, name: c.name, baseAmount: c.baseAmount !== undefined ? c.baseAmount : c.amount, amount: c.amount, frequency: 'onetime', month: null });
    });
    for (let i = 0; i < (f.billingCycle || 12); i++) {
      const mIdx = (startMonth + i) % 12;
      const mName = MONTHS[mIdx];
      components.filter(c => (c.frequency || '').toLowerCase() === 'monthly').forEach(c => {
        allReqs.push({
          uid: c.uid, key: c.uid ? `${c.uid}-${mName}` : `${c.name}-${mName}`, name: c.name, baseAmount: c.baseAmount !== undefined ? c.baseAmount : c.amount, amount: c.amount, frequency: 'monthly', month: mName, relativeIdx: i
        });
      });
    }
    const totalDiscount = components.filter(c => (c.frequency || '').toLowerCase() !== 'monthly' && c.amount < 0)
      .reduce((acc, c) => acc + Math.abs(c.amount), 0);
    let remainingDiscount = totalDiscount;
    return allReqs.map(req => {
      const deduction = Math.min(req.amount, remainingDiscount);
      remainingDiscount -= deduction;
      const structDiscount = Math.max(0, req.baseAmount - req.amount);
      return { ...req, effectiveAmount: req.amount - deduction, appliedDiscount: deduction, structuralDiscount: structDiscount };
    });
  })();

  const schedule = billingSchedule(f, student || {}, now);
  const reallocatedPayments = compPayments;

  const totalAppliedDiscount = effectiveRequirements.reduce((acc, r) => acc + (r.appliedDiscount || 0), 0);
  const lifetimeStructuralDiscount = effectiveRequirements.reduce((acc, r) => acc + (r.structuralDiscount || 0), 0);
  const realizedToDate = f.paid || 0;
  const totalEffectiveExpectedToDate = effectiveRequirements
    .filter(r => (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx)))
    .reduce((acc, r) => acc + r.effectiveAmount, 0);
  const currentDuesToDisplay = Math.max(0, totalEffectiveExpectedToDate - (f.paid || 0) - (f.discounted || 0));
  const displayedDiscountTotal = (f.discounted || 0) + lifetimeStructuralDiscount + totalAppliedDiscount;

  const getMonthStatus = (mIdx) => {
    const mName = MONTHS[mIdx];
    const reqs = effectiveRequirements.filter(r => r.month === mName);
    if (reqs.length === 0) return 'excluded';
    const isFullyPaid = reqs.every(r => isRequirementPaid(r, reallocatedPayments));
    if (isFullyPaid) return 'covered';
    const reqIdx = reqs[0].relativeIdx;
    if (reqIdx !== undefined && !schedule.isChargeable(reqIdx)) return 'excluded';
    if (reqIdx !== undefined && !schedule.isDue(reqIdx)) return 'upcoming';
    return 'pending';
  };

  const oneTimeRequirements = effectiveRequirements.filter(r => (r.frequency || '').toLowerCase() !== 'monthly');
  const oneTimePaid = oneTimeRequirements.every(r => isRequirementPaid(r, reallocatedPayments));
  const oneTimeStatus = oneTimePaid ? 'covered' : 'pending';

  const months = [];
  const monthStatuses = [];
  for (let i = 0; i < 12; i++) {
    const mIdx = (startMonth + i) % 12;
    months.push(MONTHS[mIdx]);
    monthStatuses.push(getMonthStatus(mIdx));
  }
  let firstUnpaidRelativeIdx = 12;
  for (let i = 0; i < 12; i++) {
    if (monthStatuses[i] === 'pending') { firstUnpaidRelativeIdx = i; break; }
  }
  const targetRelativeIdx = (firstUnpaidRelativeIdx < 12) ? firstUnpaidRelativeIdx : schedule.lastDueIndex;
  const currentStatus = monthStatuses[targetRelativeIdx];

  const adjustedEffectiveExpectedToDate = Math.max(0, totalEffectiveExpectedToDate - (f.discounted || 0));
  const netBalanceToDate = realizedToDate - adjustedEffectiveExpectedToDate;
  const chargeableRequirements = effectiveRequirements
    .filter(r => (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isChargeable(r.relativeIdx)));
  const annualBaseFee = chargeableRequirements.reduce((acc, r) => acc + r.baseAmount, 0);
  const annualNetFee = chargeableRequirements.reduce((acc, r) => acc + r.effectiveAmount, 0);
  const annualAdjustedExpected = Math.max(0, annualNetFee - (f.discounted || 0));
  const annualRemaining = Math.max(0, annualAdjustedExpected - realizedToDate);
  const settlementBalance = realizedToDate - annualAdjustedExpected;

  let standingStatus = 'CLEAR';
  if (currentDuesToDisplay > 0) standingStatus = `DUE: ${currentDuesToDisplay}`;
  else if (netBalanceToDate > 0) standingStatus = `AHEAD: ${netBalanceToDate}`;

  const overdueItems = [];
  if (currentDuesToDisplay > 0) {
    effectiveRequirements.forEach(r => {
      const isExpected = (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx));
      if (!isExpected) return;
      if (!isRequirementPaid(r, reallocatedPayments)) {
        const primaryKey = keyOf(r);
        const paid = reallocatedPayments[primaryKey] || 0;
        overdueItems.push({ name: r.name, detail: r.month, due: r.effectiveAmount - paid, targetKey: primaryKey });
      }
    });
  }

  const allocateFunds = (amountToAllocate, currentCompPayments, manualSelectedDues = []) => {
    const breakdown = {};
    const breakdownNames = {};
    let remaining = amountToAllocate;
    if (manualSelectedDues && manualSelectedDues.length > 0) {
      manualSelectedDues.forEach(targetKey => {
        const matchedItem = overdueItems.find(o => o.targetKey === targetKey);
        if (matchedItem && remaining > 0) {
          const allocate = Math.min(remaining, matchedItem.due);
          breakdown[targetKey] = (breakdown[targetKey] || 0) + allocate;
          breakdownNames[targetKey] = matchedItem.name;
          remaining -= allocate;
        }
      });
    } else {
      if (currentDuesToDisplay > 0 && remaining > 0) {
        effectiveRequirements.forEach(r => {
          if (remaining <= 0) return;
          const isExpected = (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx));
          if (!isExpected) return;
          if (!isRequirementPaid(r, currentCompPayments)) {
            const primaryKey = keyOf(r);
            const p = currentCompPayments[primaryKey] || 0;
            const due = r.effectiveAmount - p;
            if (due > 0) {
              const allocate = Math.min(remaining, due);
              breakdown[primaryKey] = (breakdown[primaryKey] || 0) + allocate;
              breakdownNames[primaryKey] = r.name;
              remaining -= allocate;
            }
          }
        });
      }
      if (remaining > 0) {
        effectiveRequirements.forEach(r => {
          if (remaining <= 0) return;
          const isExpected = (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx));
          if (isExpected) return;
          if (r.relativeIdx !== undefined && !schedule.isChargeable(r.relativeIdx)) return;
          if (!isRequirementPaid(r, currentCompPayments)) {
            const targetKey = keyOf(r);
            const currentP = currentCompPayments[targetKey] || 0;
            const due = r.effectiveAmount - currentP;
            if (due > 0) {
              const allocate = Math.min(remaining, due);
              breakdown[targetKey] = (breakdown[targetKey] || 0) + allocate;
              breakdownNames[targetKey] = r.name;
              remaining -= allocate;
            }
          }
        });
      }
    }
    if (remaining > 0) {
      breakdown['Unallocated'] = remaining;
      breakdownNames['Unallocated'] = 'Unallocated Funds';
    }
    return { breakdown, breakdownNames };
  };

  return {
    figures: {
      realizedToDate, expectedToDate: totalEffectiveExpectedToDate, adjustedExpectedToDate: adjustedEffectiveExpectedToDate,
      dueNow: currentDuesToDisplay, netBalanceToDate, concessionTotal: displayedDiscountTotal,
      annualBaseFee, annualNetFee, annualRemaining, settlementBalance,
    },
    standingStatus,
    oneTimeStatus,
    oneTimeCount: oneTimeRequirements.length,
    months,
    monthStatuses,
    targetRelativeIdx,
    currentStatus,
    overdueItems,
    allocate: (amount, selected = []) => allocateFunds(amount, compPayments, selected),
  };
}
