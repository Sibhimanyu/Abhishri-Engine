import { feeAccess } from '../utils/feeAccess';
import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { collection, query, where, getDocs, doc, getDoc, setDoc, orderBy, addDoc, serverTimestamp, onSnapshot, limit, writeBatch } from 'firebase/firestore';
import { firestore, functions } from '../firebase';
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { localKey, parseISODate, toDate, isDiscontinued, getDiscontinuationDate, billingSchedule } from '../utils/reportUtils';
import { componentKey } from '../../../functions/src/shared/feeAllocation.mjs';
import { requiresReference, validateReference, newIdempotencyKey, buildPaymentAuditFields } from '../utils/paymentFields';
import { ArrowLeft, PlusCircle, Printer, AlertTriangle, Layers, ListChecks, Settings2, X, Check, Trash2, CircleSlash2, Plus, IndianRupee, MessageCircle, Edit2 } from 'lucide-react';
import PaymentReceipt from './PaymentReceipt';
import { notify, confirm, ask } from '../ui/dialogs';
import { phonesIn } from '../../../functions/src/shared/phone.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// One fee component's annual figures, shared by the table (wide screens), the cards
// (phones) and the totals row.
function componentFigures(c, billingCycle) {
  const mult = c.frequency === 'monthly' ? (billingCycle || 12) : 1;
  const stdRate = c.baseAmount !== undefined ? c.baseAmount : (c.originalAmount || c.amount);
  const stdTotal = stdRate * mult;
  const netTotal = c.amount * mult;
  const wav = Math.max(0, stdTotal - netTotal);
  return { mult, stdRate, stdTotal, netTotal, wav };
}

// Human label for one payment breakdown key (e.g. "2025-<uid>-June").
function breakdownLabel(k, t, components) {
  let displayName;
  let uidStr = k;
  let monthStr = null;
  
  const monthRegex = new RegExp(`-(${MONTHS.join('|')})$`, 'i');
  const monthMatch = uidStr.match(monthRegex);
  if (monthMatch) {
    monthStr = monthMatch[1];
    uidStr = uidStr.replace(monthRegex, '');
  }
  
  const yearRegex = /^(\d{4})-/;
  if (uidStr.match(yearRegex)) {
    uidStr = uidStr.replace(yearRegex, '');
  }
  
  const comp = components?.find(c => c.uid === uidStr || c.name === uidStr);
  if (comp) {
    displayName = comp.name + (monthStr ? ` (${monthStr})` : '');
  } else if (t.breakdownNames && t.breakdownNames[k]) {
    displayName = t.breakdownNames[k] + (monthStr ? ` (${monthStr})` : '');
  } else {
    displayName = `Archived Fee` + (monthStr ? ` (${monthStr})` : '');
  }
  return displayName;
}

export default function StudentLedgerView({ studentId, wing, onBack }) {
  const { userData } = useAuth();
  const [student, setStudent] = useState(null);
  const [fees, setFees] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [availablePlans, setAvailablePlans] = useState([]);
  const [configForm, setConfigForm] = useState({ planId: '', startMonth: 5, billingCycle: 12, academicStartYear: new Date().getFullYear(), components: [] });

  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isDiscountOpen, setIsDiscountOpen] = useState(false);
  const [isEditPaymentOpen, setIsEditPaymentOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ amount: '', method: 'Cash', description: '', date: '', externalRef: '', idemKey: '' });
  const [discountForm, setDiscountForm] = useState({ amount: '', description: '', date: '' });
  const [editPaymentForm, setEditPaymentForm] = useState({ id: '', amount: '', method: 'Cash', description: '', date: '', type: '' });
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedDues, setSelectedDues] = useState([]);
  
  const [receiptTransaction, setReceiptTransaction] = useState(null);
  const [txLimit, setTxLimit] = useState(15);
  const [processingTransactionId, setProcessingTransactionId] = useState(null);
  const transactionActionRef = useRef(null);
  // Keep this aligned with the Firestore admin rule, which accepts either flag.
  const isAdmin = userData?.isAdmin || userData?.role === 'admin';
  const feesPerms = userData?.permissions?.fees_accounting || {};
  const { canLog: canLogPayment, canVoid, canSeeTotals, canConfig } = feeAccess(feesPerms, isAdmin);

  const beginTransactionAction = (transactionId) => {
    if (transactionActionRef.current) return false;
    transactionActionRef.current = transactionId;
    setProcessingTransactionId(transactionId);
    return true;
  };

  const endTransactionAction = () => {
    transactionActionRef.current = null;
    setProcessingTransactionId(null);
  };

  useEffect(() => {
    let unsubscribeFees = () => {};
    let unsubscribeTransactions = () => {};

    async function loadLedger() {
      try {
        // Real-time listener for student
        const unsubscribeStudent = onSnapshot(doc(firestore, 'students', studentId), (sDoc) => {
          if (sDoc.exists()) setStudent({ id: sDoc.id, ...sDoc.data() });
        });

        // fee_plans are only readable with config rights (not for fee-entry-only roles),
        // and only the Config modal needs them.
        if (canConfig) {
          const plansSnap = await getDocs(collection(firestore, 'fee_plans'));
          const plans = [];
          plansSnap.forEach(p => {
            const data = p.data();
            const monthlyTotal = (data.components || []).filter(c => c.frequency === 'monthly').reduce((acc, c) => acc + c.amount, 0);
            const oneTimeTotal = (data.components || []).filter(c => c.frequency === 'onetime').reduce((acc, c) => acc + c.amount, 0);
            const billingCycle = data.billingCycle || 12;
            const total = (monthlyTotal * billingCycle) + oneTimeTotal;
            plans.push({ id: p.id, ...data, total });
          });
          setAvailablePlans(plans);
        }

        // Real-time listener for fees
        unsubscribeFees = onSnapshot(doc(firestore, 'students', studentId, 'fee_ledger', 'plan_details'), (docSnap) => {
          if (docSnap.exists()) setFees(docSnap.data());
          else setFees({ total: 0, paid: 0, components: [], billingCycle: 12, startMonth: 5 });
        });

        // Real-time listener for transactions
        const txQ = query(collection(firestore, 'students', studentId, 'transactions'));
        unsubscribeTransactions = onSnapshot(txQ, (txSnap) => {
          const txs = [];
          txSnap.forEach(d => txs.push({ id: d.id, ...d.data() }));
          txs.sort((a, b) => {
            const da = a.timestamp?.toDate ? a.timestamp.toDate() : (a.timestamp ? new Date(a.timestamp) : new Date());
            const db = b.timestamp?.toDate ? b.timestamp.toDate() : (b.timestamp ? new Date(b.timestamp) : new Date());
            return db - da;
          });
          setTransactions(txs);
        });

      } catch (err) {
        console.error('Ledger error:', err);
      } finally {
        setLoading(false);
      }
    }
    loadLedger();

    return () => {
      unsubscribeFees();
      unsubscribeTransactions();
    };
  }, [studentId, wing, txLimit, canConfig]);

  const openConfigModal = () => {
    const f = fees || {};
    const comps = JSON.parse(JSON.stringify(f.components || []));
    comps.forEach(c => {
      if (!c.uid) c.uid = `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      if (c.baseAmount === undefined) {
        c.baseAmount = c.amount;
      }
    });
    setConfigForm({
      planId: f.planId || '',
      startMonth: f.startMonth !== undefined ? f.startMonth : 5,
      billingCycle: f.billingCycle || 12,
      academicStartYear: f.academicStartYear || new Date().getFullYear(),
      components: comps
    });
    setIsConfigOpen(true);
  };

  const handlePlanSelect = (e) => {
    const pId = e.target.value;
    const plan = availablePlans.find(p => p.id === pId);
    if (plan) {
      setConfigForm({ 
        ...configForm, 
        planId: pId, 
        components: plan.components.map((c, i) => ({
          ...c,
          uid: c.uid || `comp_${Date.now()}_${i}_${Math.random().toString(36).substr(2, 5)}`,
          baseAmount: c.baseAmount !== undefined ? c.baseAmount : c.amount
        }))
      });
    } else {
      setConfigForm({ ...configForm, planId: '', components: [] });
    }
  };

  const handleAddComponent = () => {
    setConfigForm(prev => ({
      ...prev,
      components: [
        ...prev.components,
        { uid: `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, name: '', frequency: 'monthly', amount: 0 }
      ]
    }));
  };

  const handleRemoveComponent = (index) => {
    setConfigForm(prev => ({
      ...prev,
      components: prev.components.filter((c, i) => i !== index)
    }));
  };

  const handleComponentChange = (index, field, value) => {
    setConfigForm(prev => ({
      ...prev,
      components: prev.components.map((c, i) => 
        i === index ? { ...c, [field]: value } : c
      )
    }));
  };

  const handleSaveConfig = async () => {
    setIsSavingConfig(true);
    const cleanComponents = configForm.components
      .filter(c => c.name.trim() !== '')
      .map(c => ({
        uid: c.uid || `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        name: c.name,
        amount: parseFloat(c.amount) || 0,
        baseAmount: c.baseAmount !== undefined ? parseFloat(c.baseAmount) : parseFloat(c.amount) || 0,
        frequency: c.frequency || 'monthly',
        type: 'academic'
      }));

    try {
      const docRef = doc(firestore, 'students', studentId, 'fee_ledger', 'plan_details');
      
      const onetime = cleanComponents.filter(c => c.frequency !== 'monthly').reduce((a, b) => a + b.amount, 0);
      const monthly = cleanComponents.filter(c => c.frequency === 'monthly').reduce((a, b) => a + b.amount, 0);
      const annualNetFee = onetime + (monthly * parseInt(configForm.billingCycle));
      
      const baseOnetime = cleanComponents.filter(c => c.frequency !== 'monthly').reduce((a, b) => a + (b.baseAmount !== undefined ? b.baseAmount : b.amount), 0);
      const baseMonthly = cleanComponents.filter(c => c.frequency === 'monthly').reduce((a, b) => a + (b.baseAmount !== undefined ? b.baseAmount : b.amount), 0);
      const annualBaseFee = baseOnetime + (baseMonthly * parseInt(configForm.billingCycle));
      
      const updatedFees = {
        planId: configForm.planId,
        startMonth: parseInt(configForm.startMonth),
        billingCycle: parseInt(configForm.billingCycle),
        academicStartYear: parseInt(configForm.academicStartYear),
        components: cleanComponents,
        total: annualBaseFee,
        annualBaseFee: annualBaseFee,
        annualNetFee: annualNetFee,
        updatedAt: new Date().toISOString()
      };


      await setDoc(docRef, updatedFees, { merge: true });
      
      setFees(prev => ({ ...prev, ...updatedFees }));
      setIsConfigOpen(false);
    } catch (err) {
      console.error(err);
      notify('Failed to save fee configuration.', 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };



  // The key a line's payments are stored under (componentPayments / breakdown), from the
  // same shared module the dues engine and logPayment use. It used to be rebuilt here
  // with an always-on year prefix, so plans saved without academicStartYear (stored
  // unprefixed) never showed a month as paid.
  const keyOf = (r) => componentKey(r, fees || {});

  const isRequirementPaid = (r, paymentsDict) => {
    if (!r || r.effectiveAmount <= 0) return true;
    const paid = paymentsDict[keyOf(r)] || 0;
    return paid >= r.effectiveAmount;
  };

  const f = fees || {};
  const components = f.components || [];
  const compPayments = f.componentPayments || {};

  const now = new Date();
  const startMonth = f.startMonth !== undefined ? f.startMonth : 5;


  const effectiveRequirements = useMemo(() => {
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
  }, [components, f.billingCycle, startMonth]);

  // Which months are billed: billing stops at the exit month for a discontinued
  // student, and months away between an earlier exit and a re-enrollment are skipped.
  // Same shared rule the backend dues engine uses, so this screen and the arrears
  // reports cannot disagree.
  const studentLeft = isDiscontinued(student);
  const exitDate = getDiscontinuationDate(student);
  const schedule = billingSchedule(f, student || {}, now);

  // We no longer use Hybrid Allocation on the frontend. The backend correctly computes and stores this in componentPayments.
  const reallocatedPayments = compPayments;

  if (loading) return (
    <CenteredSpinner />
  );

  if (!student) return <div className="p-8 text-center text-brand-text-dim">Student not found.</div>;

  const totalAppliedDiscount = effectiveRequirements.reduce((acc, r) => acc + (r.appliedDiscount || 0), 0);
  const lifetimeStructuralDiscount = effectiveRequirements.reduce((acc, r) => acc + (r.structuralDiscount || 0), 0);
  
  // Realized is strictly cash paid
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
    // Months that will never be billed (past the exit month, or while the student was
    // away) read as excluded ("not applicable") rather than 'upcoming' ("not due yet").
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
  const targetMonthName = MONTHS[(startMonth + targetRelativeIdx) % 12];
  const currentStatus = monthStatuses[targetRelativeIdx];

  const isConfigured = (f.components && f.components.length > 0) || f.total > 0;

  let displayStatusName = `${targetMonthName} Status`;
  let displayStatusValue = 'PAID', displayStatusColor = 'text-green-500', displayStatusBorder = 'border-green-500';

  if (!isConfigured) {
    displayStatusName = 'Setup Status';
    displayStatusValue = 'MISSING'; displayStatusColor = 'text-brand-text-dim'; displayStatusBorder = 'border-black/10 dark:border-white/10';
  } else if (!oneTimePaid) {
    displayStatusName = 'Base Fees';
    displayStatusValue = 'PENDING'; displayStatusColor = 'text-red-500'; displayStatusBorder = 'border-red-500';
  } else if (currentStatus === 'pending') {
    displayStatusValue = 'PENDING'; displayStatusColor = 'text-red-500'; displayStatusBorder = 'border-red-500';
  } else if (currentStatus === 'excluded') {
    displayStatusValue = 'NOT INCLUDED'; displayStatusColor = 'text-brand-text-dim'; displayStatusBorder = 'border-black/10 dark:border-white/10';
  } else if (currentDuesToDisplay > 0) {
    displayStatusValue = 'DUE'; displayStatusColor = 'text-red-500'; displayStatusBorder = 'border-red-500';
  } else if (currentStatus === 'upcoming') {
    displayStatusValue = 'UPCOMING'; displayStatusColor = 'text-brand-text-dim'; displayStatusBorder = 'border-black/20 dark:border-white/20';
  }

  // Net Balance uses Effective Expected (which already subtracts structural discount).
  // We explicitly subtract manual discounts from the Expected to get an Adjusted Expected,
  // then compare that to cash paid.
  const adjustedEffectiveExpectedToDate = Math.max(0, totalEffectiveExpectedToDate - (f.discounted || 0));
  const netBalanceToDate = realizedToDate - adjustedEffectiveExpectedToDate;

  // Total Fees displayed. Once a student has left, their "annual" figures collapse to
  // what they are billed through the exit month — that total IS the final settlement,
  // not a full year they will never attend. Months spent away are left out too.
  const chargeableRequirements = effectiveRequirements
    .filter(r => (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isChargeable(r.relativeIdx)));
  const annualBaseFee = chargeableRequirements.reduce((acc, r) => acc + r.baseAmount, 0);
  const annualNetFee = chargeableRequirements.reduce((acc, r) => acc + r.effectiveAmount, 0);
  const annualAdjustedExpected = Math.max(0, annualNetFee - (f.discounted || 0));
  const annualRemaining = Math.max(0, annualAdjustedExpected - realizedToDate);
  // For a student who has left: positive = refund owed against the final settlement.
  const settlementBalance = realizedToDate - annualAdjustedExpected;

  let standingStatus = 'CLEAR', standingColor = 'text-green-500';
  if (currentDuesToDisplay > 0) {
    standingStatus = `DUE: ₹${currentDuesToDisplay.toLocaleString('en-IN')}`;
    standingColor = 'text-red-500';
  } else if (netBalanceToDate > 0) {
    standingStatus = `AHEAD: ₹${netBalanceToDate.toLocaleString('en-IN')}`;
    standingColor = 'text-green-500';
  }

  const overdueItems = [];
  if (currentDuesToDisplay > 0) {
    effectiveRequirements.forEach(r => {
      const isExpected = (r.frequency || '').toLowerCase() !== 'monthly' || (r.relativeIdx !== undefined && schedule.isDue(r.relativeIdx));
      if (!isExpected) return;

      if (!isRequirementPaid(r, reallocatedPayments)) {
        const primaryKey = keyOf(r);
        
        const paid = reallocatedPayments[primaryKey] || 0;
        overdueItems.push({ name: r.name, detail: r.month, due: r.effectiveAmount - paid, targetKey: primaryKey, req: r });
      }
    });
  }

  const getStyleClasses = (status) => {
    if (status === 'covered') return 'bg-green-500 text-white font-bold border-transparent';
    if (status === 'pending') return 'bg-transparent text-red-500 font-bold border-2 border-red-500';
    if (status === 'upcoming') return 'bg-black/5 dark:bg-white/5 text-brand-text-dim border border-black/10 dark:border-white/10';
    if (status === 'excluded') return 'bg-transparent text-brand-text-dim/30 border border-dashed border-black/10 dark:border-white/10 opacity-50';
    return 'bg-black/5 dark:bg-white/5 text-brand-text-dim border border-black/5 dark:border-white/5';
  };

  const handleVoidTransaction = async (tx) => {
    if (tx.isVoided || tx.type === 'void' || !beginTransactionAction(tx.id)) return;
    
    try {
      const reason = await ask({
        title: `Void this transaction of ₹${tx.amount.toLocaleString()}?`,
        message: 'Please enter a reason:',
        required: true,
        confirmLabel: 'Void',
        danger: true,
      });
      if (reason === null) return;

      const vAmt = -Math.abs(tx.amount);
      
      const breakdown = {};
      if (tx.breakdown) {
         Object.entries(tx.breakdown).forEach(([k,v]) => {
            breakdown[k] = -Math.abs(v);
         });
      }

      const txCollection = collection(firestore, 'students', studentId, 'transactions');
      const txRef = doc(txCollection);
      const batch = writeBatch(firestore);
      batch.set(txRef, {
        studentId: studentId,
        studentName: student.name || `${student.firstName || ''} ${student.lastName || ''}`.trim() || 'Unknown',
        amount: vAmt,
        method: tx.method,
        description: `VOID: ${tx.description || 'Fee Payment'} (${reason || 'No reason provided'})`,
        category: tx.category || 'General Fees',
        type: 'void',
        breakdown: breakdown,
        breakdownNames: tx.breakdownNames || {},
        voidRefId: tx.id,
        timestamp: serverTimestamp(),
        addedBy: userData?.email || 'Unknown'
      });
      batch.update(doc(txCollection, tx.id), { isVoided: true });
      await batch.commit();

      logAudit({
        action: 'TRANSACTION_VOIDED',
        module: 'fees_accounting',
        targetId: tx.id,
        targetName: student.name || `${student.firstName || ''} ${student.lastName || ''}`.trim() || 'Unknown',
        performedBy: userData?.email,
        details: { amount: tx.amount, description: tx.description, reason }
      });

      notify("Transaction voided. The balancing entry has been recorded.", 'success');
    } catch (err) {
      console.error(err);
      notify("Failed to void transaction.", 'error');
    } finally {
      endTransactionAction();
    }
  };

  /**
   * Remove an accidental void reversal. The original payment is restored only when
   * this is its last reversal, so a duplicate/legacy reversal cannot make an
   * otherwise voided payment live again.
   */
  const handleRemoveVoidRecord = async (voidTx) => {
    if (!isAdmin || voidTx.type !== 'void' || !beginTransactionAction(voidTx.id)) return;

    try {
      const txCollection = collection(firestore, 'students', studentId, 'transactions');
      const originalSnapshot = voidTx.voidRefId
        ? await getDoc(doc(txCollection, voidTx.voidRefId))
        : null;
      const originalTx = originalSnapshot?.exists()
        ? { id: originalSnapshot.id, ...originalSnapshot.data() }
        : null;
      const reversalSnapshot = voidTx.voidRefId
        ? await getDocs(query(txCollection, where('voidRefId', '==', voidTx.voidRefId)))
        : null;
      const hasOtherReversals = reversalSnapshot?.docs.some(reversalDoc =>
        reversalDoc.id !== voidTx.id && reversalDoc.data().type === 'void'
      ) || false;
      const restorationMessage = originalTx && !hasOtherReversals
        ? '\n\nThe linked original payment will become active again.'
        : '';

      if (!(await confirm({
        message: `Permanently delete this void record? This cannot be undone.${restorationMessage}`,
        confirmLabel: 'Delete',
        danger: true,
      }))) return;

      const batch = writeBatch(firestore);
      batch.delete(doc(txCollection, voidTx.id));

      if (originalTx && !hasOtherReversals) {
        batch.update(doc(txCollection, originalTx.id), { isVoided: false });
      }

      await batch.commit();

      logAudit({
        action: 'VOID_RECORD_REMOVED',
        module: 'fees_accounting',
        targetId: voidTx.id,
        targetName: student?.name || voidTx.studentName || 'Unknown',
        performedBy: userData?.email,
        details: {
          amount: voidTx.amount,
          description: voidTx.description,
          voidRefId: voidTx.voidRefId || null,
          originalPaymentRestored: Boolean(originalTx && !hasOtherReversals)
        }
      });

      notify(originalTx && !hasOtherReversals
        ? 'Void record removed and the original payment restored.'
        : 'Void record removed.', 'success');
    } catch (err) {
      console.error('Failed to remove void record:', err);
      notify('Failed to remove the void record.', 'error');
    } finally {
      endTransactionAction();
    }
  };

  /**
   * Admin-only permanent deletion for a ledger entry. If an original payment was
   * already voided, its reversal rows must go with it; otherwise the reversal would
   * remain as an orphaned negative amount in the student's ledger.
   */
  const handleDeleteTransaction = async (tx) => {
    if (!isAdmin || tx.type === 'void') {
      if (tx.type === 'void') await handleRemoveVoidRecord(tx);
      return;
    }
    if (!beginTransactionAction(tx.id)) return;

    try {
      const txCollection = collection(firestore, 'students', studentId, 'transactions');
      const linkedVoidSnapshot = await getDocs(query(txCollection, where('voidRefId', '==', tx.id)));
      const linkedVoids = linkedVoidSnapshot.docs.filter(voidDoc => voidDoc.data().type === 'void');
      const linkedVoidMessage = linkedVoids.length
        ? ` Its ${linkedVoids.length} linked void record${linkedVoids.length === 1 ? '' : 's'} will also be deleted.`
        : '';

      if (!(await confirm({
        message: `Permanently delete this ${tx.type === 'discount' ? 'concession' : 'payment'} record? This cannot be undone.${linkedVoidMessage}`,
        confirmLabel: 'Delete',
        danger: true,
      }))) return;

      const batch = writeBatch(firestore);
      batch.delete(doc(txCollection, tx.id));
      linkedVoids.forEach(voidDoc => batch.delete(voidDoc.ref));
      await batch.commit();

      logAudit({
        action: 'TRANSACTION_DELETED',
        module: 'fees_accounting',
        targetId: tx.id,
        targetName: student?.name || tx.studentName || 'Unknown',
        performedBy: userData?.email,
        details: {
          amount: tx.amount,
          description: tx.description,
          type: tx.type || 'incoming',
          deletedVoidRecordIds: linkedVoids.map(voidDoc => voidDoc.id)
        }
      });

      notify('Ledger record deleted.', 'success');
    } catch (err) {
      console.error('Failed to delete ledger record:', err);
      notify('Failed to delete the ledger record.', 'error');
    } finally {
      endTransactionAction();
    }
  };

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
          // Advance payments only go to months that will actually be billed.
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
  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!paymentForm.amount || isNaN(paymentForm.amount) || Number(paymentForm.amount) <= 0) {
      return notify("Please enter a valid amount.", 'error');
    }

    const refError = validateReference(paymentForm.method, paymentForm.externalRef);
    if (refError) return notify(refError, 'error');

    setIsProcessingPayment(true);
    // Reused if this submit is retried, so the server returns the payment it already
    // recorded instead of creating a second one.
    const idemKey = paymentForm.idemKey || newIdempotencyKey();
    if (!paymentForm.idemKey) setPaymentForm(prev => ({ ...prev, idemKey }));
    try {
      // The logPayment callable (functions/src/fees/payments.js) is the one write path
      // for payments: it checks permission, the reference and the accounting period,
      // splits the amount across fee lines with the dues engine's own rules, and writes
      // the transaction and its audit entry together. The iOS app uses it too.
      const logPayment = httpsCallable(functions, 'logPayment');
      await logPayment({
        studentId,
        amount: Number(paymentForm.amount),
        method: paymentForm.method,
        description: paymentForm.description || 'Fee Payment',
        receivedOn: paymentForm.date || null,
        externalRef: paymentForm.externalRef || '',
        idempotencyKey: idemKey,
        selectedKeys: selectedDues,
        recordedVia: 'web',
      });

      setIsPaymentOpen(false);
      setPaymentForm({ amount: '', method: 'Cash', description: '', date: '', externalRef: '', idemKey: '' });
      setSelectedDues([]);
    } catch (err) {
      console.error(err);
      // The server's message says what to fix (closed period, missing reference, ...).
      notify(err?.message ? `Failed to record the payment: ${err.message}` : 'Failed to record the payment.', 'error');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleDiscountSubmit = async (e) => {
    e.preventDefault();
    if (!discountForm.amount || isNaN(discountForm.amount) || Number(discountForm.amount) <= 0) {
      return notify("Please enter a valid amount.", 'error');
    }

    setIsProcessingPayment(true);
    try {
      const pAmt = Number(discountForm.amount);
      
      const timestampValue = discountForm.date ? parseISODate(discountForm.date) : serverTimestamp();
      
      const txData = {
        amount: pAmt,
        method: 'Concession',
        description: discountForm.description || 'Fee Concession / Discount',
        date: discountForm.date ? new Date(discountForm.date).toISOString() : new Date().toISOString(),
        timestamp: timestampValue,
        category: 'Discount',
        type: 'discount',
        addedBy: userData?.email || 'Unknown'
      };

      // Auto-allocator logic for breakdown
      const { breakdown, breakdownNames } = allocateFunds(pAmt, compPayments, selectedDues);

      txData.breakdown = breakdown;
      txData.breakdownNames = breakdownNames;

      const newDiscountRef = await addDoc(collection(firestore, 'students', studentId, 'transactions'), {
        ...txData,
        studentId: studentId,
        studentName: student.name,
      });

      logAudit({
        action: 'DISCOUNT_GRANTED',
        module: 'fees_accounting',
        targetId: newDiscountRef.id,
        targetName: student.name,
        performedBy: userData?.email,
        details: { amount: pAmt, description: discountForm.description }
      });

      setIsDiscountOpen(false);
      setDiscountForm({ amount: '', description: '', date: '' });
      setSelectedDues([]);
    } catch (err) {
      console.error(err);
      notify("Failed to grant discount.", 'error');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  /**
   * The transaction's calendar day as the edit form's date input shows it — the LOCAL
   * date via localKey, never toISOString() (UTC conversion shifted early-morning IST
   * timestamps back a day). '' when the stored timestamp is missing or unparseable,
   * which is also how the save handler detects a timestamp in need of repair.
   */
  const txDateStr = (tx) => {
    if (!tx?.timestamp) return '';
    const d = toDate(tx.timestamp);
    return d.getTime() > 0 ? localKey(d) : '';
  };

  const handleEditTransaction = (tx) => {
    setEditPaymentForm({
      id: tx.id,
      amount: Math.abs(tx.amount).toString(),
      method: tx.method || 'Cash',
      description: tx.description || '',
      date: txDateStr(tx),
      externalRef: tx.externalRef || '',
      type: tx.type
    });
    setIsEditPaymentOpen(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editPaymentForm.amount || isNaN(editPaymentForm.amount) || Number(editPaymentForm.amount) <= 0) {
      return notify("Please enter a valid amount.", 'error');
    }
    setIsProcessingPayment(true);
    try {
      const pAmt = editPaymentForm.type === 'void' ? -Number(editPaymentForm.amount) : Number(editPaymentForm.amount);

      const { breakdown, breakdownNames } = allocateFunds(Math.abs(pAmt), compPayments, []);
      const originalTx = transactions.find(t => t.id === editPaymentForm.id);

      // A reference is required when RECORDING a payment (staff have it to hand), but not
      // when correcting one: most existing payments predate the field entirely, and
      // blocking a typo fix on a three-month-old entry because nobody can find the UTR
      // would be worse than the missing reference. The field is offered and carried
      // forward, so a correction is an opportunity to capture it rather than a gate.

      const corrected = {
        amount: pAmt,
        method: editPaymentForm.method,
        description: editPaymentForm.description || '',
        breakdown: breakdown,
        breakdownNames: breakdownNames
      };
      // Only rewrite the timestamp when the user actually changed the date. Rewriting it
      // unconditionally destroyed the original time of day on every edit (a description
      // typo fix reshuffled the transaction's position in daily reports). A changed date
      // keeps the original time of day, transplanted onto the chosen LOCAL calendar day.
      // A transaction whose stored timestamp is missing/corrupt gets stamped "now" even
      // on a no-op date — otherwise it could never be repaired and stayed permanently
      // invisible to every date-ranged report (it sorts to epoch 1970).
      const originalDateStr = txDateStr(originalTx);
      let correctedTimestamp = originalTx?.timestamp ?? serverTimestamp();
      if (editPaymentForm.date !== originalDateStr) {
        if (editPaymentForm.date) {
          const d = parseISODate(editPaymentForm.date);
          const orig = toDate(originalTx?.timestamp);
          if (orig.getTime() > 0) d.setHours(orig.getHours(), orig.getMinutes(), orig.getSeconds(), orig.getMilliseconds());
          correctedTimestamp = d;
        } else {
          correctedTimestamp = serverTimestamp();
        }
      } else if (!originalDateStr) {
        correctedTimestamp = serverTimestamp();
      }
      corrected.timestamp = correctedTimestamp;

      // APPEND-ONLY CORRECTION (docs/payments-data-model-review.md phase 3).
      // Editing a posted payment in place rewrote history: a period that had already been
      // reconciled could change afterwards with no trace. A correction now posts three
      // facts atomically instead — the original is flagged voided, a reversal row cancels
      // it, and the corrected values go in as a new payment. The ledger only ever grows,
      // and the UI still presents it to staff as a single "edit".
      const tsCollection = collection(firestore, 'students', studentId, 'transactions');
      const reversalRef = doc(tsCollection);
      const replacementKey = newIdempotencyKey();
      const replacementRef = doc(tsCollection, replacementKey);
      const originalRef = doc(tsCollection, editPaymentForm.id);
      const originalAmount = Number(originalTx?.amount) || 0;
      const receivedAt = correctedTimestamp instanceof Date ? correctedTimestamp : new Date();
      const correctionName = student?.name || originalTx?.studentName || 'Unknown';

      const batch = writeBatch(firestore);
      batch.update(originalRef, { isVoided: true });
      batch.set(reversalRef, {
        studentId,
        studentName: correctionName,
        amount: -originalAmount,
        method: originalTx?.method || 'Cash',
        description: `CORRECTION: superseded by a revised entry`,
        category: originalTx?.category || 'General Fees',
        type: 'void',
        breakdown: Object.fromEntries(Object.entries(originalTx?.breakdown || {}).map(([k, v]) => [k, -Math.abs(Number(v) || 0)])),
        breakdownNames: originalTx?.breakdownNames || {},
        voidRefId: editPaymentForm.id,
        correctionOf: editPaymentForm.id,
        timestamp: originalTx?.timestamp ?? serverTimestamp(),
        receivedAt: originalTx?.receivedAt ?? originalTx?.timestamp ?? null,
        periodKey: originalTx?.periodKey ?? null,
        recordedAt: serverTimestamp(),
        addedBy: userData?.email || 'Unknown',
        schemaVersion: 2,
      });
      batch.set(replacementRef, {
        ...corrected,
        studentId,
        studentName: correctionName,
        category: originalTx?.category || 'General Fees',
        type: originalTx?.type === 'discount' ? 'discount' : 'incoming',
        addedBy: userData?.email || 'Unknown',
        recordedAt: serverTimestamp(),
        supersedes: editPaymentForm.id,
        ...buildPaymentAuditFields({
          receivedAt,
          method: editPaymentForm.method,
          externalRef: editPaymentForm.externalRef ?? originalTx?.externalRef,
          idempotencyKey: replacementKey,
        }),
      });
      await batch.commit();

      logAudit({
        action: 'TRANSACTION_CORRECTED',
        module: 'fees_accounting',
        targetId: editPaymentForm.id,
        targetName: student?.name || originalTx?.studentName || 'Unknown',
        performedBy: userData?.email,
        details: {
          amount: { from: originalTx?.amount ?? null, to: pAmt },
          method: { from: originalTx?.method ?? null, to: editPaymentForm.method },
          description: { from: originalTx?.description ?? null, to: editPaymentForm.description },
          date: { from: originalTx?.timestamp ?? null, to: editPaymentForm.date || null },
          reversalId: reversalRef.id,
          replacementId: replacementKey
        }
      });

      setIsEditPaymentOpen(false);
    } catch (err) {
      console.error(err);
      notify("Failed to edit transaction.", 'error');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Annual totals across every fee component (table footer and the phone totals card).
  const componentTotals = components.reduce((acc, c) => {
    const { stdTotal, netTotal, wav } = componentFigures(c, f.billingCycle);
    return {
      stdTotal: acc.stdTotal + stdTotal,
      wav: acc.wav + wav,
      netTotal: acc.netTotal + netTotal
    };
  }, { stdTotal: 0, wav: 0, netTotal: 0 });

  // Row actions for one payment, shared by the table and the phone cards. `tap` makes
  // every button at least 40px tall for touch.
  const renderTxActions = (t, isDynamicallyVoided, tap = false) => {
    const tapClass = tap ? ' min-h-10 min-w-10 justify-center' : '';
    return (
      <>
        <button 
          onClick={() => setReceiptTransaction(t)}
          className={`p-2 text-brand-primary hover:bg-brand-primary/10 rounded-lg transition-colors${tap ? ' inline-flex items-center' : ''}${tapClass}`}
          title="Print Receipt"
        >
          <Printer size={16} />
        </button>
        {canLogPayment && canVoid && (
          <button 
            onClick={() => handleEditTransaction(t)}
            className={`p-2 text-blue-500 hover:bg-blue-500/10 rounded-lg transition-colors${tap ? ' inline-flex items-center' : ''}${tapClass}`}
            title="Edit Transaction"
          >
            <Edit2 size={16} />
          </button>
        )}
        {canVoid && !isDynamicallyVoided && t.type !== 'void' && (
          <button 
            onClick={() => handleVoidTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-amber-600 hover:bg-amber-500/10 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed${tapClass}`}
            title="Void Transaction"
            aria-label="Void transaction"
          >
            <CircleSlash2 size={16} />
            <span className="text-xs font-bold">Void</span>
          </button>
        )}
        {isAdmin && t.type === 'void' && (
          <button
            onClick={() => handleDeleteTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-red-500 hover:bg-red-500/10 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed${tapClass}`}
            title="Remove void record and restore original payment"
            aria-label="Delete void record"
          >
            <Trash2 size={16} />
            <span className="text-xs font-bold">Delete</span>
          </button>
        )}
        {isAdmin && t.type !== 'void' && (
          <button
            onClick={() => handleDeleteTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-red-500 hover:bg-red-500/10 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed${tapClass}`}
            title="Permanently delete ledger record"
            aria-label="Permanently delete ledger record"
          >
            <Trash2 size={16} />
            <span className="text-xs font-bold">Delete</span>
          </button>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="flex items-center gap-2 text-brand-text-dim hover:text-brand-text transition-colors bg-black/5 dark:bg-white/5 px-3 py-1.5 rounded-lg text-sm font-medium w-fit">
        <ArrowLeft size={16} /> Back to Ledger
      </button>

      {studentLeft && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <CircleSlash2 size={20} className="text-amber-600 shrink-0" />
          <div className="text-sm">
            <p className="font-bold text-amber-700 dark:text-amber-400">
              Discontinued{exitDate ? ` · last day ${exitDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
            </p>
            <p className="text-brand-text-dim mt-0.5">
              Fees are billed for {schedule.chargeable.length} month{schedule.chargeable.length === 1 ? '' : 's'} only.
              {/* Measured against the final settlement, not dues-to-date: with an exit date
                  still ahead, the months up to it are owed even though not yet due. */}
              {' '}{!canSeeTotals ? '' : annualRemaining > 0
                ? `Final settlement outstanding: ₹${annualRemaining.toLocaleString('en-IN')}.`
                : settlementBalance > 0
                  ? `Overpaid by ₹${settlementBalance.toLocaleString('en-IN')} — refund due.`
                  : 'Account fully settled.'}
              {student.discontinuation?.reason ? ` Reason: ${student.discontinuation.reason}.` : ''}
            </p>
          </div>
        </div>
      )}

      <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-brand-text flex items-center gap-2">
            {student.name}
            {studentLeft && (
              <span className="text-[10px] uppercase tracking-wide bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-bold">
                Discontinued
              </span>
            )}
            <span className="text-[10px] bg-black/5 dark:bg-white/5 text-brand-text-dim px-2 py-0.5 rounded-full font-mono font-medium">
              ID: {student.id.slice(-6).toUpperCase()}
            </span>
          </h1>
          <p className="text-sm font-medium text-brand-text-dim mt-1">
            {studentLeft
              ? `Billed ${schedule.chargeable.length} of ${f.billingCycle || 12} months`
              : `${f.billingCycle || 12}-Month Cycle${schedule.paused.length ? ` · ${schedule.paused.length} month${schedule.paused.length === 1 ? '' : 's'} not billed (away)` : ''}`}
          </p>
        </div>
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4 md:gap-6 w-full md:w-auto">
          <div className="text-left md:text-right">
            <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-1">Standing</p>
            <p className={`font-black text-lg ${standingColor}`}>{standingStatus}</p>
          </div>
          {/* Phones: Log Payment across the top, Config and Discount side by side below it. */}
          <div className="flex flex-wrap-reverse md:flex-nowrap items-center gap-2 md:gap-3">
            {canConfig && (
              <button 
                onClick={openConfigModal}
                className="flex-1 md:flex-none justify-center bg-black/5 dark:bg-white/5 hover:bg-brand-primary/10 text-brand-text-dim hover:text-brand-primary px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors text-sm whitespace-nowrap"
                title="Configure Fee Plan"
              >
                <Settings2 size={18} /> Config
              </button>
            )}
            {canLogPayment && (
              <div className="contents md:flex md:gap-2">
                {canConfig && (
                <button 
                  onClick={() => { setSelectedDues([]); setIsDiscountOpen(true); }}
                  className="flex-1 md:flex-none justify-center bg-brand-secondary/10 hover:bg-brand-secondary/20 text-brand-secondary px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors text-sm whitespace-nowrap"
                >
                  <PlusCircle size={18} /> Discount
                </button>
                )}
                <button 
                  onClick={() => { setSelectedDues([]); setPaymentForm(prev => ({ ...prev, externalRef: '', idemKey: newIdempotencyKey() })); setIsPaymentOpen(true); }}
                  className="basis-full md:basis-auto justify-center bg-brand-primary hover:bg-brand-primary-hover text-white px-5 py-3 md:py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-sm transition-colors text-sm whitespace-nowrap"
                >
                  <PlusCircle size={18} /> Log Payment
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-4 ${canSeeTotals ? 'md:grid-cols-6' : 'md:grid-cols-2'}`}>
        {canSeeTotals && (<>
        <div className="bg-brand-card border border-brand-card-border p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-2">{studentLeft ? 'Base Fee Billed' : 'Base Annual Fee'}</p>
          <p className="text-2xl font-black text-brand-text">₹{annualBaseFee.toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-brand-card border border-brand-card-border p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-2">Realized to Date</p>
          <p className="text-2xl font-black text-green-500">₹{realizedToDate.toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-brand-secondary/10 border-brand-secondary/20 border rounded-2xl p-5 text-brand-secondary">
          <p className="text-sm font-bold opacity-80 uppercase tracking-widest mb-1">Annual Discount</p>
          <p className="text-2xl font-black text-brand-secondary">₹{displayedDiscountTotal.toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-brand-card border border-brand-card-border p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-2">{studentLeft ? 'Final Settlement' : 'Annual Remaining'}</p>
          <p className="text-2xl font-black text-brand-text">₹{annualRemaining.toLocaleString('en-IN')}</p>
        </div>
        </>)}
        <div className="bg-brand-card border border-brand-card-border p-5 rounded-2xl flex flex-col justify-between">
          <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-2">Current Dues</p>
          <p className={`text-2xl font-black ${currentDuesToDisplay > 0 ? 'text-red-500' : 'text-green-500'}`}>₹{currentDuesToDisplay.toLocaleString('en-IN')}</p>
        </div>
        <div className={`bg-brand-card border-b-4 ${displayStatusBorder} p-5 rounded-2xl flex flex-col justify-between`}>
          <p className="text-[10px] font-bold text-brand-text-dim uppercase tracking-wider mb-2">{displayStatusName}</p>
          <p className={`text-2xl font-black ${displayStatusColor}`}>{displayStatusValue}</p>
        </div>
      </div>

      {overdueItems.length > 0 && (
        <div className="bg-red-500/5 border border-red-500/20 border-l-4 border-l-red-500 p-6 rounded-2xl">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-2 text-red-500">
              <AlertTriangle size={20} />
              <h3 className="font-bold text-lg">Action Required: Pending Dues Breakdown</h3>
            </div>
            {canLogPayment && (
              <button 
                onClick={() => {
                  // First usable number on the record (a field may hold two, or text around the number).
                  const [phone] = [student.phone, student.fatherPhone, student.motherPhone].flatMap(phonesIn);
                  if (!phone) return notify("No phone number found for this student.", 'error');
                  
                  let msg = `Dear Parent,\nThis is a gentle reminder that fee dues of ₹${currentDuesToDisplay.toLocaleString('en-IN')} are pending for ${student.name}.\n\n`;
                  if (overdueItems.length > 0) {
                     msg += `Pending Breakdown:\n`;
                     overdueItems.forEach(i => {
                        msg += `- ${i.name} ${i.detail ? `(${i.detail})` : ''}: ₹${i.due.toLocaleString('en-IN')}\n`;
                     });
                  }
                  msg += `\nPlease clear the dues at the earliest. Ignore if already paid.\n- Abhishri Academy`;
                  
                  const encodedMsg = encodeURIComponent(msg);
                  window.open(`https://wa.me/${phone.slice(1)}?text=${encodedMsg}`, '_blank');
                }}
                className="bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#25D366] px-4 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 border border-[#25D366]/20 text-sm shrink-0"
              >
                <MessageCircle size={16} /> Send Reminder
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {overdueItems.map((item, i) => (
              <div key={i} className="bg-brand-bg/50 border border-brand-card-border p-3 rounded-xl">
                <p className="text-xs font-bold text-brand-text-dim uppercase tracking-wider mb-1">{item.name} {item.detail ? `(${item.detail})` : ''}</p>
                <p className="text-lg font-black text-red-500">₹{item.due.toLocaleString('en-IN')}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl">
        <div className="flex justify-between items-center mb-6">
          <h3 className="font-bold text-lg text-brand-text">Academic Coverage Timeline</h3>
          <div className="hidden sm:flex items-center gap-4 text-[10px] font-bold text-brand-text-dim uppercase tracking-wider">
            <span className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-green-500 rounded-sm"></div> Covered</span>
            <span className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-red-500 rounded-sm"></div> Pending</span>
            <span className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-brand-text-dim rounded-sm opacity-20"></div> Upcoming</span>
          </div>
        </div>
        <div className="flex gap-2 w-full overflow-x-auto pb-2 custom-scrollbar">
          {oneTimeRequirements.length > 0 && (
            <div className={`shrink-0 w-16 h-12 flex items-center justify-center rounded-lg text-[10px] font-bold tracking-wider uppercase ${getStyleClasses(oneTimeStatus)}`}>SETUP</div>
          )}
          {months.map((m, i) => (
            <div key={i} className={`flex-1 min-w-[3rem] h-12 flex items-center justify-center rounded-lg text-xs font-bold tracking-wider ${getStyleClasses(monthStatuses[i])}`}>
              {m.substring(0, 3).toUpperCase()}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-6 pb-20">
        {canSeeTotals && (
        <div>
          <h3 className="font-bold text-lg text-brand-text flex items-center gap-2 mb-4"><Layers size={20} className="text-brand-secondary" /> Detailed Fee Architecture</h3>
          <div className="bg-brand-card border border-brand-card-border rounded-xl overflow-hidden">
          <div className="hidden md:block print:block overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-black/5 dark:bg-white/5 border-b border-brand-card-border text-brand-text font-bold text-xs uppercase">
                <tr>
                  <th className="px-6 py-4">Component</th>
                  <th className="px-6 py-4">Term Rate</th>
                  <th className="px-6 py-4 text-center">Cycle</th>
                  <th className="px-6 py-4 text-right">Std Annual</th>
                  <th className="px-6 py-4 text-right">Waiver</th>
                  <th className="px-6 py-4 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-card-border text-brand-text font-medium">
                {components.length > 0 ? components.map((c, i) => {
                  const { mult, stdRate, stdTotal, netTotal, wav } = componentFigures(c, f.billingCycle);
                  return (
                    <tr key={i} className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold">{c.name}</div>
                        <div className="text-[10px] text-brand-text-dim uppercase mt-1">{c.frequency}</div>
                      </td>
                      <td className="px-6 py-4">₹{stdRate.toLocaleString('en-IN')}</td>
                      <td className="px-6 py-4 text-center">{mult}x</td>
                      <td className="px-6 py-4 text-right">₹{stdTotal.toLocaleString('en-IN')}</td>
                      <td className="px-6 py-4 text-right text-red-500 font-bold">{wav > 0 ? `-₹${wav.toLocaleString('en-IN')}` : '—'}</td>
                      <td className="px-6 py-4 text-right font-black text-brand-primary">₹{netTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  )
                }) : <tr><td colSpan="6" className="text-center py-8 text-brand-text-dim">No components configured.</td></tr>}
              </tbody>
              <tfoot className="bg-black/5 dark:bg-white/5 border-t border-brand-card-border text-brand-text font-bold">
                {components.length > 0 && (() => {
                  const totals = componentTotals;
                  return (
                    <tr>
                      <td className="px-6 py-4 text-right uppercase tracking-wider text-xs" colSpan="3">Total Annual Architecture</td>
                      <td className="px-6 py-4 text-right text-base">₹{totals.stdTotal.toLocaleString('en-IN')}</td>
                      <td className="px-6 py-4 text-right text-red-500 text-base">{totals.wav > 0 ? `-₹${totals.wav.toLocaleString('en-IN')}` : '—'}</td>
                      <td className="px-6 py-4 text-right font-black text-brand-primary text-base">₹{totals.netTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  );
                })()}
              </tfoot>
            </table>
          </div>

          {/* Phones: one card per component, totals card last. */}
          <div className="md:hidden print:hidden divide-y divide-brand-card-border text-brand-text">
            {components.length > 0 ? components.map((c, i) => {
              const { mult, stdRate, stdTotal, netTotal, wav } = componentFigures(c, f.billingCycle);
              return (
                <div key={i} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm break-words">{c.name}</div>
                      <div className="text-[10px] text-brand-text-dim uppercase mt-0.5">{c.frequency}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-brand-primary text-sm whitespace-nowrap">₹{netTotal.toLocaleString('en-IN')}</div>
                      <div className="text-[10px] text-brand-text-dim uppercase mt-0.5">Net payable</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-brand-text-dim">
                    <span>Rate <span className="font-medium text-brand-text">₹{stdRate.toLocaleString('en-IN')}</span> × {mult}</span>
                    <span>Std <span className="font-medium text-brand-text">₹{stdTotal.toLocaleString('en-IN')}</span></span>
                    {wav > 0 && <span>Waiver <span className="font-bold text-red-500">-₹{wav.toLocaleString('en-IN')}</span></span>}
                  </div>
                </div>
              );
            }) : <div className="text-center py-8 text-sm text-brand-text-dim">No components configured.</div>}
            {components.length > 0 && (
              <div className="px-4 py-3 bg-black/5 dark:bg-white/5 font-bold">
                <div className="flex items-start justify-between gap-3">
                  <div className="uppercase tracking-wider text-xs min-w-0">Total Annual Architecture</div>
                  <div className="font-black text-brand-primary text-base whitespace-nowrap">₹{componentTotals.netTotal.toLocaleString('en-IN')}</div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-brand-text-dim font-medium">
                  <span>Std <span className="text-brand-text">₹{componentTotals.stdTotal.toLocaleString('en-IN')}</span></span>
                  <span>Waiver <span className="text-red-500 font-bold">{componentTotals.wav > 0 ? `-₹${componentTotals.wav.toLocaleString('en-IN')}` : '—'}</span></span>
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
        )}

        <div>
          <h3 className="font-bold text-lg text-brand-text flex items-center gap-2 mb-4"><ListChecks size={20} className="text-green-500" /> Payment Audit Trail</h3>
          <div className="bg-brand-card border border-brand-card-border rounded-xl overflow-hidden">
          <div className="hidden md:block print:block overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-black/5 dark:bg-white/5 border-b border-brand-card-border text-brand-text font-bold text-xs uppercase">
                <tr>
                  <th className="px-6 py-4">Date</th>
                  <th className="px-6 py-4">Ref / Details</th>
                  <th className="px-6 py-4 text-right">Amount</th>
                  <th className="px-6 py-4 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-card-border text-brand-text font-medium">
                {transactions.length > 0 ? transactions.slice(0, txLimit).map((t) => {
                  const d = t.timestamp?.toDate ? t.timestamp.toDate() : (t.timestamp ? new Date(t.timestamp) : new Date());
                  const isDynamicallyVoided = transactions.some(v => v.type === 'void' && v.voidRefId === t.id);
                  return (
                    <tr key={t.id} className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold">{d.toLocaleDateString()}</div>
                        <div className="text-[10px] text-brand-text-dim uppercase mt-1">{d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-normal min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10">{t.method || 'CASH'}</span>
                          <span className="text-sm font-medium">{t.description || t.reference || t.details || 'No ref'}</span>
                        </div>
                        {t.breakdown && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {Object.entries(t.breakdown).map(([k, v]) => {
                              const displayName = breakdownLabel(k, t, components);
                              return (
                                <span key={k} className="text-[10px] px-1.5 py-0.5 bg-black/5 dark:bg-white/5 rounded text-brand-text-dim border border-black/5 dark:border-white/5">
                                  {displayName}: <span className="font-bold text-brand-text">₹{v.toLocaleString('en-IN')}</span>
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </td>
                      <td className={`px-6 py-4 text-right font-black text-lg ${t.type === 'void' ? 'text-red-500' : 'text-green-500'} ${isDynamicallyVoided ? 'line-through opacity-50' : ''}`}>
                        {t.type === 'void' ? '' : '₹'}{t.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-4 text-right print:hidden">
                        <div className="flex items-center justify-end gap-2">
                          {renderTxActions(t, isDynamicallyVoided)}
                        </div>
                      </td>
                    </tr>
                  )
                }) : <tr><td colSpan="3" className="text-center py-8 text-brand-text-dim">No transactions recorded.</td></tr>}
              </tbody>
            </table>
          </div>

          {/* Phones: one card per payment with the same actions. */}
          <div className="md:hidden print:hidden divide-y divide-brand-card-border text-brand-text">
            {transactions.length > 0 ? transactions.slice(0, txLimit).map((t) => {
              const d = t.timestamp?.toDate ? t.timestamp.toDate() : (t.timestamp ? new Date(t.timestamp) : new Date());
              const isDynamicallyVoided = transactions.some(v => v.type === 'void' && v.voidRefId === t.id);
              return (
                <div key={t.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10 shrink-0">{t.method || 'CASH'}</span>
                        <span className="text-sm font-medium break-words min-w-0">{t.description || t.reference || t.details || 'No ref'}</span>
                      </div>
                      <div className="text-xs text-brand-text-dim mt-1">
                        {d.toLocaleDateString()} · {d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <div className={`font-black text-base whitespace-nowrap ${t.type === 'void' ? 'text-red-500' : 'text-green-500'} ${isDynamicallyVoided ? 'line-through opacity-50' : ''}`}>
                      {t.type === 'void' ? '' : '₹'}{t.amount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  {t.breakdown && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {Object.entries(t.breakdown).map(([k, v]) => (
                        <span key={k} className="text-[10px] px-1.5 py-0.5 bg-black/5 dark:bg-white/5 rounded text-brand-text-dim border border-black/5 dark:border-white/5 break-words">
                          {breakdownLabel(k, t, components)}: <span className="font-bold text-brand-text">₹{v.toLocaleString('en-IN')}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-1 mt-2">
                    {renderTxActions(t, isDynamicallyVoided, true)}
                  </div>
                </div>
              );
            }) : <div className="text-center py-8 text-sm text-brand-text-dim">No transactions recorded.</div>}
          </div>
            {transactions.length > txLimit && (
              <div className="p-4 text-center border-t border-brand-card-border bg-black/5 dark:bg-white/5">
                <button 
                  onClick={() => setTxLimit(prev => prev + 15)}
                  className="min-h-10 text-sm font-medium text-brand-secondary hover:text-brand-secondary-hover transition-colors"
                >
                  Load More History
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fee Config Modal */}
      {isConfigOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-brand-card border border-brand-card-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-brand-card-border flex items-center justify-between bg-brand-sidebar">
              <h2 className="text-xl font-bold text-brand-text flex items-center gap-2">
                <Settings2 className="text-brand-primary" />
                Fee Configuration: {student.name}
              </h2>
              <button onClick={() => setIsConfigOpen(false)} className="text-brand-text-dim hover:text-brand-text p-2 hover:bg-black/5 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                
                {/* Left Col: Setup */}
                <div className="space-y-6">
                  <div>
                    <label className="text-sm font-medium text-brand-text-dim mb-1 block">Fee Plan Base</label>
                    <select 
                      value={configForm.planId} 
                      onChange={handlePlanSelect}
                      className="w-full bg-brand-bg border border-brand-card-border rounded-lg px-4 py-2 text-brand-text focus:border-brand-primary outline-none"
                    >
                      <option value="">-- Custom / Select Plan --</option>
                      {availablePlans.map(p => (
                        <option key={p.id} value={p.id}>{p.name} (₹{p.total || 0})</option>
                      ))}
                    </select>
                    <p className="text-xs text-brand-text-dim mt-1">Selecting a plan overwrites the components below.</p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-brand-text-dim mb-1 block">Start Month</label>
                      <select 
                        value={configForm.startMonth} 
                        onChange={e => setConfigForm({...configForm, startMonth: parseInt(e.target.value)})}
                        className="w-full bg-brand-bg border border-brand-card-border rounded-lg px-4 py-2 text-brand-text focus:border-brand-primary outline-none"
                      >
                        {MONTHS.map((m, i) => (
                          <option key={m} value={i}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-brand-text-dim mb-1 block">Cycle Length (Months)</label>
                      <input 
                        type="number" min="1" max="12"
                        value={configForm.billingCycle} 
                        onChange={e => setConfigForm({...configForm, billingCycle: e.target.value})}
                        className="w-full bg-brand-bg border border-brand-card-border rounded-lg px-4 py-2 text-brand-text focus:border-brand-primary outline-none"
                      />
                    </div>
                  </div>
                  
                  <div>
                    <label className="text-sm font-medium text-brand-text-dim mb-1 block">Academic Start Year</label>
                    <input 
                      type="number"
                      value={configForm.academicStartYear} 
                      onChange={e => setConfigForm({...configForm, academicStartYear: e.target.value})}
                      className="w-full bg-brand-bg border border-brand-card-border rounded-lg px-4 py-2 text-brand-text focus:border-brand-primary outline-none"
                    />
                  </div>

                  <div className="bg-brand-bg border border-brand-card-border rounded-xl p-5 mt-6">
                    <h4 className="text-xs font-bold text-brand-text-dim uppercase tracking-wider mb-2">Estimated Annual Revenue</h4>
                    <div className="text-3xl font-black text-brand-primary flex items-center gap-1">
                      <IndianRupee size={24} className="opacity-70" />
                      {(
                        (configForm.components.filter(c => c.frequency === 'monthly').reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0) * (parseInt(configForm.billingCycle) || 12)) +
                        configForm.components.filter(c => c.frequency !== 'monthly').reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0)
                      ).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Right Col: Components */}
                <div className="lg:col-span-2">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-brand-text">Fee Components</h3>
                    <button onClick={handleAddComponent} className="text-sm font-medium text-brand-primary hover:text-brand-primary-hover flex items-center gap-1">
                      <Plus size={14} /> Add Item
                    </button>
                  </div>
                  
                  <div className="space-y-3">
                    <datalist id="fee-categories">
                      <option value="Tuition Fee" />
                      <option value="Transport Fee" />
                      <option value="Admission Fee" />
                      <option value="Material Fee" />
                      <option value="Annual Registration Fee" />
                      <option value="Food & Dining Fee" />
                      <option value="Concession" />
                    </datalist>
                    {configForm.components.map((comp, idx) => (
                      <div key={comp.uid || idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-black/5 dark:bg-white/5 p-3 rounded-lg border border-brand-card-border/50">
                        <div className="flex-1 w-full sm:w-auto">
                          <input 
                            type="text" value={comp.name} placeholder="Fee Item Name"
                            list="fee-categories"
                            onChange={(e) => handleComponentChange(idx, 'name', e.target.value)}
                            className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                          />
                        </div>
                        <div className="w-full sm:w-32">
                          <select 
                            value={comp.frequency}
                            onChange={(e) => handleComponentChange(idx, 'frequency', e.target.value)}
                            className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                          >
                            <option value="monthly">Monthly</option>
                            <option value="onetime">One-Time</option>
                          </select>
                        </div>
                        <div className="w-full sm:w-48 flex items-center gap-2">
                          <div className="flex-1 relative">
                            {comp.baseAmount !== undefined && parseFloat(comp.baseAmount) !== parseFloat(comp.amount) && (
                              <div className="absolute -top-5 left-0 text-[10px] font-bold text-red-500 bg-red-500/10 px-1.5 py-0.5 rounded">
                                Base: ₹{comp.baseAmount}
                              </div>
                            )}
                            <input 
                              type="number" value={comp.amount} placeholder="Amount"
                              onChange={(e) => handleComponentChange(idx, 'amount', e.target.value)}
                              className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                            />
                          </div>
                          <button onClick={() => handleRemoveComponent(idx)} className="w-8 h-8 flex items-center justify-center text-red-500 hover:bg-red-500/10 rounded-md transition-colors shrink-0 sm:hidden">
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <button onClick={() => handleRemoveComponent(idx)} className="hidden sm:flex w-8 h-8 items-center justify-center text-red-500 hover:bg-red-500/10 rounded-md transition-colors shrink-0">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    
                    {configForm.components.length === 0 && (
                      <div className="text-center py-8 text-brand-text-dim border-2 border-dashed border-brand-card-border rounded-xl">
                        No components added. Click "Add Item" to start.
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>

            <div className="p-6 border-t border-brand-card-border bg-brand-sidebar flex justify-end gap-3 shrink-0">
              <button onClick={() => setIsConfigOpen(false)} className="px-4 py-2 rounded-lg font-medium text-brand-text hover:bg-black/5 transition-colors">Cancel</button>
              <button onClick={handleSaveConfig} disabled={isSavingConfig} className="px-4 sm:px-6 py-2 bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-50 text-white rounded-lg font-bold transition-colors flex items-center gap-2 whitespace-nowrap">
                {isSavingConfig ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div> : <Check size={18} />} 
                {isSavingConfig ? 'Applying...' : 'Apply Configuration'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {isDiscountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-brand-card border border-brand-card-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-brand-card-border flex items-center justify-between bg-black/5 dark:bg-white/5">
              <h2 className="text-lg font-bold text-brand-text flex items-center gap-2">
                <PlusCircle className="text-brand-secondary" /> Grant Concession / Discount
              </h2>
              <button onClick={() => setIsDiscountOpen(false)} className="text-brand-text-dim hover:text-brand-text transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleDiscountSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Amount Owed Currently</label>
                <div className="text-xl font-black text-brand-primary">₹{currentDuesToDisplay.toLocaleString('en-IN')}</div>
              </div>
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Discount Amount (₹) <span className="text-red-500">*</span></label>
                <input 
                  type="number" 
                  min="1"
                  required
                  value={discountForm.amount} 
                  onChange={(e) => {
                    setDiscountForm({...discountForm, amount: e.target.value});
                    setSelectedDues([]); 
                  }}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                  placeholder="e.g. 5000"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Discount Date (Optional for Backdating)</label>
                <input 
                  type="date" 
                  value={discountForm.date || ''} 
                  onChange={(e) => setDiscountForm({...discountForm, date: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                />
              </div>

              {overdueItems.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-brand-text-dim mb-2">Discount Allocation Checklist (Optional)</label>
                  <div className="space-y-1 max-h-40 overflow-y-auto custom-scrollbar p-2 border border-brand-card-border rounded-md bg-black/5 dark:bg-white/5">
                    {overdueItems.map((item, idx) => (
                      <label key={idx} className="flex items-center gap-3 cursor-pointer p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-md transition-colors">
                        <input 
                          type="checkbox" 
                          checked={selectedDues.includes(item.targetKey)}
                          onChange={(e) => {
                            let newSelected = [...selectedDues];
                            if (e.target.checked) newSelected.push(item.targetKey);
                            else newSelected = newSelected.filter(k => k !== item.targetKey);
                            setSelectedDues(newSelected);
                            
                            if (newSelected.length > 0) {
                              const sum = newSelected.reduce((acc, k) => {
                                const matched = overdueItems.find(o => o.targetKey === k);
                                return acc + (matched ? matched.due : 0);
                              }, 0);
                              setDiscountForm(prev => ({...prev, amount: sum.toString()}));
                            }
                          }}
                          className="w-4 h-4 text-brand-primary rounded border-gray-300 focus:ring-brand-primary"
                        />
                        <div className="flex-1 text-sm font-medium text-brand-text">
                          {item.name} {item.detail && <span className="text-brand-text-dim">({item.detail})</span>}
                        </div>
                        <div className="text-sm font-bold text-red-500">
                          ₹{item.due.toLocaleString('en-IN')}
                        </div>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] text-brand-text-dim mt-1">Check items to explicitly apply discount, or leave blank to auto-allocate.</p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Reason (Optional)</label>
                <input 
                  type="text" 
                  value={discountForm.description} 
                  onChange={(e) => setDiscountForm({...discountForm, description: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                  placeholder="e.g. Scholarship, Hardship"
                />
              </div>

              <div className="pt-4 border-t border-brand-card-border flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsDiscountOpen(false)}
                  className="px-4 py-2 rounded-md font-medium text-brand-text-dim hover:text-brand-text hover:bg-black/5 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isProcessingPayment}
                  className="bg-brand-secondary hover:bg-brand-secondary-hover text-white px-6 py-2 rounded-md font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {isProcessingPayment ? 'Processing...' : 'Grant Discount'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {isPaymentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-brand-card border border-brand-card-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-brand-card-border flex items-center justify-between bg-black/5 dark:bg-white/5">
              <h2 className="text-lg font-bold text-brand-text flex items-center gap-2">
                <IndianRupee className="text-green-500" /> Log Fee Payment
              </h2>
              <button onClick={() => setIsPaymentOpen(false)} className="text-brand-text-dim hover:text-brand-text transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handlePaymentSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Amount Owed Currently</label>
                <div className="text-xl font-black text-brand-primary">₹{currentDuesToDisplay.toLocaleString('en-IN')}</div>
              </div>
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Payment Amount (₹) <span className="text-red-500">*</span></label>
                <input 
                  type="number" 
                  min="1"
                  required
                  value={paymentForm.amount} 
                  onChange={(e) => {
                    setPaymentForm({...paymentForm, amount: e.target.value});
                    setSelectedDues([]); // Clear manual checklist if amount is typed directly
                  }}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                  placeholder="e.g. 5000"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Payment Date (Optional for Backdating)</label>
                <input 
                  type="date" 
                  value={paymentForm.date || ''} 
                  onChange={(e) => setPaymentForm({...paymentForm, date: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                />
              </div>

              {overdueItems.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-brand-text-dim mb-2">Pending Dues Checklist (Optional)</label>
                  <div className="space-y-1 max-h-40 overflow-y-auto custom-scrollbar p-2 border border-brand-card-border rounded-md bg-black/5 dark:bg-white/5">
                    {overdueItems.map((item, idx) => (
                      <label key={idx} className="flex items-center gap-3 cursor-pointer p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-md transition-colors">
                        <input 
                          type="checkbox" 
                          checked={selectedDues.includes(item.targetKey)}
                          onChange={(e) => {
                            let newSelected = [...selectedDues];
                            if (e.target.checked) newSelected.push(item.targetKey);
                            else newSelected = newSelected.filter(k => k !== item.targetKey);
                            setSelectedDues(newSelected);
                            
                            // Auto-sum amount based on checklist
                            if (newSelected.length > 0) {
                              const sum = newSelected.reduce((acc, k) => {
                                const matched = overdueItems.find(o => o.targetKey === k);
                                return acc + (matched ? matched.due : 0);
                              }, 0);
                              setPaymentForm(prev => ({...prev, amount: sum.toString()}));
                            }
                          }}
                          className="w-4 h-4 text-brand-primary rounded border-gray-300 focus:ring-brand-primary"
                        />
                        <div className="flex-1 text-sm font-medium text-brand-text">
                          {item.name} {item.detail && <span className="text-brand-text-dim">({item.detail})</span>}
                        </div>
                        <div className="text-sm font-bold text-red-500">
                          ₹{item.due.toLocaleString('en-IN')}
                        </div>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] text-brand-text-dim mt-1">Check items to explicitly allocate payment, or leave blank to auto-allocate.</p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Payment Method</label>
                <select 
                  value={paymentForm.method} 
                  onChange={(e) => setPaymentForm({...paymentForm, method: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                >
                  <option value="Cash">Cash</option>
                  <option value="GPay/UPI">GPay / UPI</option>
                  <option value="Bank Transfer">Bank Transfer / NEFT</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Card">Card</option>
                </select>
              </div>

              {/* Reference number: the only thing that lets a payment be matched to a bank
                  statement line. Shown only for methods that actually produce one. */}
              {requiresReference(paymentForm.method) && (
                <div>
                  <label className="block text-sm font-medium text-brand-text-dim mb-1">
                    Reference Number <span className="text-red-500">*</span>
                    <span className="font-normal text-brand-text-dim"> ({paymentForm.method === 'Cheque' ? 'cheque no.' : 'UTR / txn ID'})</span>
                  </label>
                  <input
                    type="text"
                    value={paymentForm.externalRef}
                    onChange={(e) => setPaymentForm({ ...paymentForm, externalRef: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                    placeholder={paymentForm.method === 'Cheque' ? 'e.g. 004512' : 'e.g. 431234567890'}
                  />
                  <p className="text-[10px] text-brand-text-dim mt-1">
                    Needed to reconcile this payment against the bank statement later.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Description (Optional)</label>
                <input 
                  type="text" 
                  value={paymentForm.description} 
                  onChange={(e) => setPaymentForm({...paymentForm, description: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                  placeholder="e.g. April Tuition Fee"
                />
              </div>

              <div className="pt-4 border-t border-brand-card-border flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsPaymentOpen(false)}
                  className="px-4 py-2 rounded-md font-medium text-brand-text-dim hover:text-brand-text hover:bg-black/5 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isProcessingPayment}
                  className="bg-brand-primary hover:bg-brand-primary-hover text-white px-6 py-2 rounded-md font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {isProcessingPayment ? 'Saving...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Payment Modal */}
      {isEditPaymentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-brand-card border border-brand-card-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-brand-card-border flex items-center justify-between bg-black/5 dark:bg-white/5">
              <h2 className="text-lg font-bold text-brand-text flex items-center gap-2">
                <Edit2 className="text-blue-500" /> Edit Transaction
              </h2>
              <button onClick={() => setIsEditPaymentOpen(false)} className="text-brand-text-dim hover:text-brand-text transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleEditSubmit} className="p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Amount (₹) <span className="text-red-500">*</span></label>
                <input 
                  type="number" 
                  min="1"
                  required
                  value={editPaymentForm.amount} 
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, amount: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Date</label>
                <input 
                  type="date" 
                  value={editPaymentForm.date || ''} 
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, date: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Method</label>
                <select 
                  value={editPaymentForm.method} 
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, method: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                >
                  <option value="Cash">Cash</option>
                  <option value="GPay/UPI">GPay / UPI</option>
                  <option value="Bank Transfer">Bank Transfer / NEFT</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Card">Card</option>
                  {/* 'Concession' is deliberately NOT offered: a type:'incoming' payment
                      relabelled as Concession is still counted as paid money by the dues
                      engine, so the label only made the reports disagree with the ledger.
                      Real concessions go through Grant Concession, which writes type:'discount'.
                      Keyed on the ORIGINAL method (not the live form value) so a mis-click
                      to another method doesn't unmount the option and strand the user. */}
                  {transactions.find(t => t.id === editPaymentForm.id)?.method === 'Concession' && <option value="Concession">Concession</option>}
                </select>
              </div>

              {requiresReference(editPaymentForm.method) && (
                <div>
                  <label className="block text-sm font-medium text-brand-text-dim mb-1">
                    Reference Number
                    <span className="font-normal text-brand-text-dim"> (optional on a correction)</span>
                  </label>
                  <input
                    type="text"
                    value={editPaymentForm.externalRef || ''}
                    onChange={(e) => setEditPaymentForm({ ...editPaymentForm, externalRef: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                    placeholder="Add the UTR / txn ID if you have it"
                  />
                </div>
              )}
              
              <div>
                <label className="block text-sm font-medium text-brand-text-dim mb-1">Description</label>
                <input 
                  type="text" 
                  value={editPaymentForm.description} 
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, description: e.target.value})}
                  className="w-full bg-brand-bg border border-brand-card-border rounded-md px-3 py-2 text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/50"
                />
              </div>

              <div className="pt-4 border-t border-brand-card-border flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsEditPaymentOpen(false)}
                  className="px-4 py-2 rounded-md font-medium text-brand-text-dim hover:text-brand-text hover:bg-black/5 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isProcessingPayment}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-md font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {isProcessingPayment ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {receiptTransaction && (
        <PaymentReceipt 
          receiptTransaction={receiptTransaction} 
          student={student} 
          wing={wing} 
          components={components} 
          onClose={() => setReceiptTransaction(null)} 
        />
      )}
    </div>
  );
}
