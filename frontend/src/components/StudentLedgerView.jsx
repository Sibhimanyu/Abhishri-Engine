import { feeAccess } from '../utils/feeAccess';
import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect, useRef } from 'react';
import { collection, query, where, getDocs, doc, getDoc, setDoc, orderBy, serverTimestamp, onSnapshot, limit } from 'firebase/firestore';
import { firestore, functions } from '../firebase';
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';
import { localKey, parseISODate, toDate, isDiscontinued, getDiscontinuationDate } from '../utils/reportUtils';
import { feeStanding, allocatePayment } from '../../../functions/src/shared/feeAllocation.mjs';
import { voidEntries, correctionEntries, concessionEntries, deleteEntries, removeVoidEntries } from '../utils/ledgerEntries';
import { writeLedgerEntries } from '../utils/ledgerWriter';
import { requiresReference, validateReference, newIdempotencyKey } from '../utils/paymentFields';
import { ArrowLeft, PlusCircle, Printer, AlertTriangle, Layers, ListChecks, Settings2, Check, Trash2, CircleSlash2, Plus, IndianRupee, MessageCircle, Edit2 } from 'lucide-react';
import PaymentReceipt from './PaymentReceipt';
import { notify, confirm, ask } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { Field } from '../ui/Field';
import { controlClass } from '../ui/styles';
import { phonesIn } from '../../../functions/src/shared/phone.mjs';

// Labels in the ledger's dialogs.
const LABEL = 'block text-sm font-medium text-brand-text-dim mb-1';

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
  // The config and edit forms as they were when opened, to tell whether anything was changed.
  const [configAtOpen, setConfigAtOpen] = useState('');
  const [editAtOpen, setEditAtOpen] = useState('');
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
    const form = {
      planId: f.planId || '',
      startMonth: f.startMonth !== undefined ? f.startMonth : 5,
      billingCycle: f.billingCycle || 12,
      academicStartYear: f.academicStartYear || new Date().getFullYear(),
      components: comps
    };
    setConfigForm(form);
    setConfigAtOpen(JSON.stringify(form));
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



  const f = fees || {};
  const components = f.components || [];
  const now = new Date();

  // Everything this screen shows about what is owed comes from feeStanding, the same
  // shared module the dues engine (reconcileStudent) stores financialSummary with, so
  // the two cannot disagree. It reads paid/discounted/componentPayments as the engine
  // stored them on the plan. Billing stops at the exit month for a discontinued
  // student, and months away between an earlier exit and a re-enrollment are skipped.
  const standing = feeStanding(f, student, now);
  const { schedule } = standing;
  const studentLeft = isDiscontinued(student);
  const exitDate = getDiscontinuationDate(student);

  if (loading) return (
    <CenteredSpinner />
  );

  if (!student) return <div className="p-8 text-center text-brand-text-dim">Student not found.</div>;

  // Realized is strictly cash paid
  const realizedToDate = standing.paid;
  const currentDuesToDisplay = standing.dueNow;
  const displayedDiscountTotal = standing.concessionTotal;

  const oneTimePaid = standing.oneTimePaid;
  const oneTimeStatus = oneTimePaid ? 'covered' : 'pending';
  const months = standing.timeline.map(m => m.month);
  const monthStatuses = standing.timeline.map(m => m.status);
  // The month the status card speaks for: the first pending one, else the latest billed.
  const { month: targetMonthName, status: currentStatus } = standing.statusMonth;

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

  // Total Fees displayed. Once a student has left, their "annual" figures collapse to
  // what they are billed through the exit month — that total IS the final settlement,
  // not a full year they will never attend. Months spent away are left out too.
  // settlementBalance, for a student who has left: positive = refund owed.
  const { annualBaseFee, annualRemaining, settlementBalance } = standing;

  let standingStatus = 'CLEAR', standingColor = 'text-green-500';
  if (currentDuesToDisplay > 0) {
    standingStatus = `DUE: ₹${currentDuesToDisplay.toLocaleString('en-IN')}`;
    standingColor = 'text-red-500';
  } else if (standing.aheadBy > 0) {
    standingStatus = `AHEAD: ₹${standing.aheadBy.toLocaleString('en-IN')}`;
    standingColor = 'text-green-500';
  }

  const overdueItems = standing.overdue;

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

      await writeLedgerEntries(studentId, voidEntries({
        tx, reason, student, studentId, by: userData?.email, serverTime: serverTimestamp(),
      }));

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
      // The reversal is filed in the original's accounting period, and a closed period
      // refuses it (as it does a correction).
      notify(err?.code === 'permission-denied' && tx.periodKey
        ? `Couldn't void this transaction. If ${tx.periodKey} is closed for accounting, reopen it first.`
        : "Failed to void transaction.", 'error');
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

      await writeLedgerEntries(studentId, removeVoidEntries({
        voidId: voidTx.id,
        restoreId: originalTx && !hasOtherReversals ? originalTx.id : null,
      }));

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

      await writeLedgerEntries(studentId, deleteEntries({ txId: tx.id, linkedVoidIds: linkedVoids.map(voidDoc => voidDoc.id) }));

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
      
      // Split across fee lines with the same rules logPayment uses for payments.
      const { breakdown, breakdownNames } = allocatePayment({ plan: f, schedule, amount: pAmt, selectedKeys: selectedDues });

      const { concession: newConcessionId } = await writeLedgerEntries(studentId, concessionEntries({
        amount: pAmt,
        description: discountForm.description,
        date: discountForm.date,
        timestamp: discountForm.date ? parseISODate(discountForm.date) : serverTimestamp(),
        now: new Date(),
        breakdown,
        breakdownNames,
        student,
        studentId,
        by: userData?.email,
      }));

      logAudit({
        action: 'DISCOUNT_GRANTED',
        module: 'fees_accounting',
        targetId: newConcessionId,
        targetName: student.name,
        performedBy: userData?.email,
        details: { amount: pAmt, description: discountForm.description }
      });

      setIsDiscountOpen(false);
      setDiscountForm({ amount: '', description: '', date: '' });
      setSelectedDues([]);
    } catch (err) {
      console.error(err);
      notify("Failed to grant the concession.", 'error');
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
    const form = {
      id: tx.id,
      amount: Math.abs(tx.amount).toString(),
      method: tx.method || 'Cash',
      description: tx.description || '',
      date: txDateStr(tx),
      externalRef: tx.externalRef || '',
      type: tx.type
    };
    setEditPaymentForm(form);
    setEditAtOpen(JSON.stringify(form));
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

      const { breakdown, breakdownNames } = allocatePayment({ plan: f, schedule, amount: Math.abs(pAmt) });
      const originalTx = transactions.find(t => t.id === editPaymentForm.id);

      // A reference is required when RECORDING a payment (staff have it to hand), but not
      // when correcting one: most existing payments predate the field entirely, and
      // blocking a typo fix on a three-month-old entry because nobody can find the UTR
      // would be worse than the missing reference. The field is offered and carried
      // forward, so a correction is an opportunity to capture it rather than a gate.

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

      // APPEND-ONLY CORRECTION (docs/payments-data-model-review.md phase 3).
      // Editing a posted payment in place rewrote history: a period that had already been
      // reconciled could change afterwards with no trace. A correction now posts three
      // facts atomically instead — the original is flagged voided, a reversal row cancels
      // it, and the corrected values go in as a new payment. The ledger only ever grows,
      // and the UI still presents it to staff as a single "edit".
      const replacementKey = newIdempotencyKey();
      const { reversal: reversalId } = await writeLedgerEntries(studentId, correctionEntries({
        original: originalTx,
        originalId: editPaymentForm.id,
        corrected: {
          amount: pAmt,
          method: editPaymentForm.method,
          description: editPaymentForm.description || '',
          breakdown,
          breakdownNames,
          timestamp: correctedTimestamp,
          externalRef: editPaymentForm.externalRef,
        },
        student,
        studentId,
        by: userData?.email,
        serverTime: serverTimestamp(),
        now: new Date(),
        replacementId: replacementKey,
      }));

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
          reversalId,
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
    const tapClass = tap ? ' min-h-10' : '';
    return (
      <>
        <Button
          variant="ghost" size="icon" icon={Printer}
          onClick={() => setReceiptTransaction(t)}
          className="text-brand-primary! hover:bg-brand-primary/10!"
          title="Print Receipt"
          aria-label="Print receipt"
        />
        {canLogPayment && canVoid && (
          <Button
            variant="ghost" size="icon" icon={Edit2}
            onClick={() => handleEditTransaction(t)}
            className="text-blue-500! hover:bg-blue-500/10!"
            title="Edit Transaction"
            aria-label="Edit transaction"
          />
        )}
        {canVoid && !isDynamicallyVoided && t.type !== 'void' && (
          <Button
            variant="ghost" size="sm" icon={CircleSlash2}
            onClick={() => handleVoidTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`font-bold text-amber-600! hover:bg-amber-500/10!${tapClass}`}
            title="Void Transaction"
            aria-label="Void transaction"
          >
            Void
          </Button>
        )}
        {isAdmin && t.type === 'void' && (
          <Button
            variant="ghost" size="sm" icon={Trash2}
            onClick={() => handleDeleteTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`font-bold text-red-500! hover:bg-red-500/10!${tapClass}`}
            title="Remove void record and restore original payment"
            aria-label="Delete void record"
          >
            Delete
          </Button>
        )}
        {isAdmin && t.type !== 'void' && (
          <Button
            variant="ghost" size="sm" icon={Trash2}
            onClick={() => handleDeleteTransaction(t)}
            disabled={processingTransactionId !== null}
            className={`font-bold text-red-500! hover:bg-red-500/10!${tapClass}`}
            title="Permanently delete ledger record"
            aria-label="Permanently delete ledger record"
          >
            Delete
          </Button>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={onBack} className="w-fit text-sm">
        Back to Ledger
      </Button>

      {studentLeft && (
        <Alert
          tone="warning"
          icon={CircleSlash2}
          className="rounded-2xl p-4"
          title={`Discontinued${exitDate ? ` · last day ${exitDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`}
        >
            <p>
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
        </Alert>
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
          {/* Phones: Log Payment across the top, Config and Concession side by side below it. */}
          <div className="flex flex-wrap-reverse md:flex-nowrap items-center gap-2 md:gap-3">
            {canConfig && (
              <Button
                variant="secondary" icon={Settings2}
                onClick={openConfigModal}
                className="flex-1 md:flex-none whitespace-nowrap font-bold"
                title="Configure Fee Plan"
              >
                Config
              </Button>
            )}
            {canLogPayment && (
              <div className="contents md:flex md:gap-2">
                {canConfig && (
                <Button
                  variant="secondary" icon={PlusCircle}
                  onClick={() => { setSelectedDues([]); setIsDiscountOpen(true); }}
                  className="flex-1 md:flex-none whitespace-nowrap font-bold text-brand-secondary! bg-brand-secondary/10! hover:bg-brand-secondary/20! border-transparent!"
                >
                  Concession
                </Button>
                )}
                <Button
                  variant="primary" icon={PlusCircle}
                  onClick={() => { setSelectedDues([]); setPaymentForm(prev => ({ ...prev, externalRef: '', idemKey: newIdempotencyKey() })); setIsPaymentOpen(true); }}
                  className="basis-full md:basis-auto whitespace-nowrap py-3 md:py-2"
                >
                  Log Payment
                </Button>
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
          <p className="text-sm font-bold opacity-80 uppercase tracking-widest mb-1">Annual Concession</p>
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
              <Button
                variant="secondary" icon={MessageCircle}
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
                className="shrink-0 font-bold bg-[#25D366]/10! hover:bg-[#25D366]/20! text-[#25D366]! border-[#25D366]/20!"
              >
                Send Reminder
              </Button>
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
          {standing.hasOneTimeLines && (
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
                <Button
                  variant="ghost"
                  onClick={() => setTxLimit(prev => prev + 15)}
                  className="min-h-10 text-brand-secondary! hover:text-brand-secondary-hover!"
                >
                  Load More History
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fee Config Modal */}
      {isConfigOpen && (
        <Modal
          size="xl"
          icon={Settings2}
          title={`Fee Configuration: ${student.name}`}
          onClose={() => setIsConfigOpen(false)}
          dirty={JSON.stringify(configForm) !== configAtOpen}
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsConfigOpen(false)}>Cancel</Button>
              <Button variant="primary" icon={Check} onClick={handleSaveConfig} loading={isSavingConfig} className="whitespace-nowrap">
                {isSavingConfig ? 'Applying...' : 'Apply Configuration'}
              </Button>
            </>
          }
        >
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                {/* Left Col: Setup */}
                <div className="space-y-6">
                  <Field label="Fee Plan Base" labelClassName={LABEL} hint="Selecting a plan overwrites the components below.">
                    <select
                      value={configForm.planId}
                      onChange={handlePlanSelect}
                      className={`w-full ${controlClass}`}
                    >
                      <option value="">-- Custom / Select Plan --</option>
                      {availablePlans.map(p => (
                        <option key={p.id} value={p.id}>{p.name} (₹{p.total || 0})</option>
                      ))}
                    </select>
                  </Field>

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Start Month" labelClassName={LABEL}>
                      <select
                        value={configForm.startMonth}
                        onChange={e => setConfigForm({...configForm, startMonth: parseInt(e.target.value)})}
                        className={`w-full ${controlClass}`}
                      >
                        {MONTHS.map((m, i) => (
                          <option key={m} value={i}>{m}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Cycle Length (Months)" labelClassName={LABEL}>
                      <input
                        type="number" min="1" max="12"
                        value={configForm.billingCycle}
                        onChange={e => setConfigForm({...configForm, billingCycle: e.target.value})}
                        className={`w-full ${controlClass}`}
                      />
                    </Field>
                  </div>

                  <Field label="Academic Start Year" labelClassName={LABEL}>
                    <input
                      type="number"
                      value={configForm.academicStartYear}
                      onChange={e => setConfigForm({...configForm, academicStartYear: e.target.value})}
                      className={`w-full ${controlClass}`}
                    />
                  </Field>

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
                    <Button variant="ghost" size="sm" icon={Plus} onClick={handleAddComponent} className="text-brand-primary! hover:text-brand-primary-hover!">
                      Add Item
                    </Button>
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
                            aria-label="Fee item name"
                            list="fee-categories"
                            onChange={(e) => handleComponentChange(idx, 'name', e.target.value)}
                            className={`w-full ${controlClass}`}
                          />
                        </div>
                        <div className="w-full sm:w-32">
                          <select
                            value={comp.frequency}
                            aria-label="How often"
                            onChange={(e) => handleComponentChange(idx, 'frequency', e.target.value)}
                            className={`w-full ${controlClass}`}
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
                              aria-label="Amount"
                              onChange={(e) => handleComponentChange(idx, 'amount', e.target.value)}
                              className={`w-full ${controlClass}`}
                            />
                          </div>
                          <Button variant="ghost" size="icon" icon={Trash2} aria-label={`Remove ${comp.name || 'fee item'}`} onClick={() => handleRemoveComponent(idx)} className="sm:hidden text-red-500! hover:bg-red-500/10!" />
                        </div>
                        <Button variant="ghost" size="icon" icon={Trash2} aria-label={`Remove ${comp.name || 'fee item'}`} onClick={() => handleRemoveComponent(idx)} className="max-sm:hidden text-red-500! hover:bg-red-500/10!" />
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
        </Modal>
      )}

      {/* Concession Modal */}
      {isDiscountOpen && (
        <Modal
          icon={PlusCircle}
          title="Grant Concession"
          onClose={() => setIsDiscountOpen(false)}
          onSubmit={handleDiscountSubmit}
          dirty={!!(discountForm.amount || discountForm.description || discountForm.date || selectedDues.length)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsDiscountOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={isProcessingPayment} className="bg-brand-secondary! hover:bg-brand-secondary-hover!">
                {isProcessingPayment ? 'Processing...' : 'Grant Concession'}
              </Button>
            </>
          }
        >
            <div className="space-y-5">
              <div>
                <p className="block text-sm font-medium text-brand-text-dim mb-1">Amount Owed Currently</p>
                <div className="text-xl font-black text-brand-primary">₹{currentDuesToDisplay.toLocaleString('en-IN')}</div>
              </div>
              <Field label={<>Concession Amount (₹) <span className="text-red-500">*</span></>} labelClassName={LABEL}>
                <input
                  type="number"
                  min="1"
                  required
                  value={discountForm.amount}
                  onChange={(e) => {
                    setDiscountForm({...discountForm, amount: e.target.value});
                    setSelectedDues([]);
                  }}
                  className={`w-full ${controlClass}`}
                  placeholder="e.g. 5000"
                />
              </Field>

              <Field label="Concession Date (Optional for Backdating)" labelClassName={LABEL}>
                <input
                  type="date"
                  value={discountForm.date || ''}
                  onChange={(e) => setDiscountForm({...discountForm, date: e.target.value})}
                  className={`w-full ${controlClass}`}
                />
              </Field>

              {overdueItems.length > 0 && (
                <fieldset>
                  <legend className="block text-sm font-medium text-brand-text-dim mb-2">Concession Allocation Checklist (Optional)</legend>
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
                        <div className="flex-1 min-w-0 text-sm font-medium text-brand-text">
                          {item.name} {item.detail && <span className="text-brand-text-dim">({item.detail})</span>}
                        </div>
                        <div className="text-sm font-bold text-red-500 whitespace-nowrap">
                          ₹{item.due.toLocaleString('en-IN')}
                        </div>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] text-brand-text-dim mt-1">Check items to explicitly apply the concession, or leave blank to auto-allocate.</p>
                </fieldset>
              )}

              <Field label="Reason (Optional)" labelClassName={LABEL}>
                <input
                  type="text"
                  value={discountForm.description}
                  onChange={(e) => setDiscountForm({...discountForm, description: e.target.value})}
                  className={`w-full ${controlClass}`}
                  placeholder="e.g. Scholarship, Hardship"
                />
              </Field>
            </div>
        </Modal>
      )}

      {/* Payment Modal */}
      {isPaymentOpen && (
        <Modal
          icon={IndianRupee}
          title="Log Fee Payment"
          onClose={() => setIsPaymentOpen(false)}
          onSubmit={handlePaymentSubmit}
          dirty={!!(paymentForm.amount || paymentForm.description || paymentForm.date || paymentForm.externalRef || paymentForm.method !== 'Cash' || selectedDues.length)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsPaymentOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={isProcessingPayment}>
                {isProcessingPayment ? 'Saving...' : 'Confirm Payment'}
              </Button>
            </>
          }
        >
            <div className="space-y-5">
              <div>
                <p className="block text-sm font-medium text-brand-text-dim mb-1">Amount Owed Currently</p>
                <div className="text-xl font-black text-brand-primary">₹{currentDuesToDisplay.toLocaleString('en-IN')}</div>
              </div>
              <Field label={<>Payment Amount (₹) <span className="text-red-500">*</span></>} labelClassName={LABEL}>
                <input
                  type="number"
                  min="1"
                  required
                  value={paymentForm.amount}
                  onChange={(e) => {
                    setPaymentForm({...paymentForm, amount: e.target.value});
                    setSelectedDues([]); // Clear manual checklist if amount is typed directly
                  }}
                  className={`w-full ${controlClass}`}
                  placeholder="e.g. 5000"
                />
              </Field>

              <Field label="Payment Date (Optional for Backdating)" labelClassName={LABEL}>
                <input
                  type="date"
                  value={paymentForm.date || ''}
                  onChange={(e) => setPaymentForm({...paymentForm, date: e.target.value})}
                  className={`w-full ${controlClass}`}
                />
              </Field>

              {overdueItems.length > 0 && (
                <fieldset>
                  <legend className="block text-sm font-medium text-brand-text-dim mb-2">Pending Dues Checklist (Optional)</legend>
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
                        <div className="flex-1 min-w-0 text-sm font-medium text-brand-text">
                          {item.name} {item.detail && <span className="text-brand-text-dim">({item.detail})</span>}
                        </div>
                        <div className="text-sm font-bold text-red-500 whitespace-nowrap">
                          ₹{item.due.toLocaleString('en-IN')}
                        </div>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] text-brand-text-dim mt-1">Check items to explicitly allocate payment, or leave blank to auto-allocate.</p>
                </fieldset>
              )}

              <Field label="Payment Method" labelClassName={LABEL}>
                <select
                  value={paymentForm.method}
                  onChange={(e) => setPaymentForm({...paymentForm, method: e.target.value})}
                  className={`w-full ${controlClass}`}
                >
                  <option value="Cash">Cash</option>
                  <option value="GPay/UPI">GPay / UPI</option>
                  <option value="Bank Transfer">Bank Transfer / NEFT</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Card">Card</option>
                </select>
              </Field>

              {/* Reference number: the only thing that lets a payment be matched to a bank
                  statement line. Shown only for methods that actually produce one. */}
              {requiresReference(paymentForm.method) && (
                <Field
                  labelClassName={LABEL}
                  label={<>
                    Reference Number <span className="text-red-500">*</span>
                    <span className="font-normal text-brand-text-dim"> ({paymentForm.method === 'Cheque' ? 'cheque no.' : 'UTR / txn ID'})</span>
                  </>}
                  hint="Needed to reconcile this payment against the bank statement later."
                >
                  <input
                    type="text"
                    value={paymentForm.externalRef}
                    onChange={(e) => setPaymentForm({ ...paymentForm, externalRef: e.target.value })}
                    className={`w-full ${controlClass}`}
                    placeholder={paymentForm.method === 'Cheque' ? 'e.g. 004512' : 'e.g. 431234567890'}
                  />
                </Field>
              )}

              <Field label="Description (Optional)" labelClassName={LABEL}>
                <input
                  type="text"
                  value={paymentForm.description}
                  onChange={(e) => setPaymentForm({...paymentForm, description: e.target.value})}
                  className={`w-full ${controlClass}`}
                  placeholder="e.g. April Tuition Fee"
                />
              </Field>
            </div>
        </Modal>
      )}

      {/* Edit Payment Modal */}
      {isEditPaymentOpen && (
        <Modal
          icon={Edit2}
          title="Edit Transaction"
          onClose={() => setIsEditPaymentOpen(false)}
          onSubmit={handleEditSubmit}
          dirty={JSON.stringify(editPaymentForm) !== editAtOpen}
          footer={
            <>
              <Button variant="ghost" onClick={() => setIsEditPaymentOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={isProcessingPayment}>
                {isProcessingPayment ? 'Saving...' : 'Save Changes'}
              </Button>
            </>
          }
        >
            <div className="space-y-5">
              <Field label={<>Amount (₹) <span className="text-red-500">*</span></>} labelClassName={LABEL}>
                <input
                  type="number"
                  min="1"
                  required
                  value={editPaymentForm.amount}
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, amount: e.target.value})}
                  className={`w-full ${controlClass}`}
                />
              </Field>

              <Field label="Date" labelClassName={LABEL}>
                <input
                  type="date"
                  value={editPaymentForm.date || ''}
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, date: e.target.value})}
                  className={`w-full ${controlClass}`}
                />
              </Field>

              <Field label="Method" labelClassName={LABEL}>
                <select
                  value={editPaymentForm.method}
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, method: e.target.value})}
                  className={`w-full ${controlClass}`}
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
              </Field>

              {requiresReference(editPaymentForm.method) && (
                <Field
                  labelClassName={LABEL}
                  label={<>
                    Reference Number
                    <span className="font-normal text-brand-text-dim"> (optional on a correction)</span>
                  </>}
                >
                  <input
                    type="text"
                    value={editPaymentForm.externalRef || ''}
                    onChange={(e) => setEditPaymentForm({ ...editPaymentForm, externalRef: e.target.value })}
                    className={`w-full ${controlClass}`}
                    placeholder="Add the UTR / txn ID if you have it"
                  />
                </Field>
              )}

              <Field label="Description" labelClassName={LABEL}>
                <input
                  type="text"
                  value={editPaymentForm.description}
                  onChange={(e) => setEditPaymentForm({...editPaymentForm, description: e.target.value})}
                  className={`w-full ${controlClass}`}
                />
              </Field>
            </div>
        </Modal>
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
