import { localKey, parseISODate, toDate } from '../utils/reportUtils';
import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { collection, query, where, onSnapshot, doc, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { firestore, storage } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Plus, Upload, Wallet, Receipt, ExternalLink, Building2, Trash2, Pencil } from 'lucide-react';
import { logAudit } from '../utils/auditLog';
import { useExpenseCategories } from '../utils/useExpenseCategories';
import { withCurrent } from '../utils/expenseCategories';
import { notify, confirm } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { Field } from '../ui/Field';
import { EmptyState } from '../ui/Layout';
import { controlClass, buttonClass } from '../ui/styles';
import { walletTotals } from '../../../functions/src/shared/wallet.mjs';
import { isEnteredBy } from '../../../functions/src/shared/expenseOwner.mjs';
import imageCompression from 'browser-image-compression';

// A new expense: paid by the school, blank category (= the first on the list), on `dateStr`.
const blankExpense = (dateStr) => ({ source: 'office', amount: '', category: '', details: '', date: dateStr, file: null });
// The form compared for unsaved changes (a picked file is checked on its own).
const formKey = (data) => JSON.stringify({ ...data, file: null });

// Labels in the Log Expense dialog.
const LABEL = 'block text-sm font-bold text-brand-text mb-1.5';

// Credit/debit and display date for one expense row, shared by the table (wide
// screens) and the cards (phones).
function describeExpense(t) {
  const isCredit = t.type === 'funding';
  const dateStr = t.timestamp?.toDate ? t.timestamp.toDate().toLocaleDateString() : new Date(t.timestamp || Date.now()).toLocaleDateString();
  return { isCredit, dateStr };
}

export default function FeesMyExpenses() {
  const { currentUser, userData, person } = useAuth();
  const { pickable: categoryChoices } = useExpenseCategories();
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState(null);
  
  // Wallet info
  const [walletBalance, setWalletBalance] = useState(0);

  // Modal
  const location = useLocation();
  // Opened straight to Log Expense when another screen navigates here with { action: 'add' }.
  const [isLogExpenseOpen, setIsLogExpenseOpen] = useState(() => location.state?.action === 'add');

  useEffect(() => {
    if (location.state?.action === 'add') window.history.replaceState({}, document.title);
  }, [location.state]);

  const [expenseData, setExpenseData] = useState(() => blankExpense(localKey(new Date())));
  // The form as it was when the dialog opened (without the picked file), to tell whether
  // anything was changed.
  const [expenseAtOpen, setExpenseAtOpen] = useState(() => formKey(blankExpense(localKey(new Date()))));
  const [isSaving, setIsSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [editingExpense, setEditingExpense] = useState(null); // the expense doc being edited, or null when logging a new one

  const email = currentUser?.email?.toLowerCase() || null;
  // The signed-in person (their staff record; AuthContext, shared/person.mjs). Someone signed in
  // with a code has no email: they are known by staff id alone.
  const staffId = userData?.staffId || null;
  const staffName = person?.name || 'Me';
  // Who an expense is recorded as entered by: my email, or my uid when I have none (the same
  // stored identity the rules accept, isMe in firestore.rules).
  const enteredByMe = email || currentUser?.uid || null;
  const me = { staffId, email };
  const isMine = (t) => isEnteredBy(t, me);

  useEffect(() => {
    if (!staffId && !email) return undefined;

    // My Expenses = rows I entered + my wallet's rows. Entered by me: createdByStaffId (new
    // rows, and old ones once backfilled) or, for rows from before it, createdBy my email.
    // My wallet: by staffId (shared/wallet.mjs); staffEmail kept for older email-only rows.
    const queries = [];
    if (staffId) {
      queries.push(where('createdByStaffId', '==', staffId), where('staffId', '==', staffId));
    }
    if (email) {
      queries.push(where('createdBy', '==', email), where('staffEmail', '==', email));
    }

    const byQuery = queries.map(() => null); // each listener's rows, null until it first loads
    const update = () => {
      if (byQuery.some((rows) => rows === null)) return;
      const merged = new Map();
      byQuery.forEach((rows) => rows.forEach((t) => merged.set(t.id, t)));
      const allExp = Array.from(merged.values()).sort((a, b) => {
        const tA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp || 0);
        const tB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp || 0);
        return tB - tA;
      });
      setExpenses(allExp);
      // The one wallet rule (shared/wallet.mjs): rows by staffId, the same rule the
      // stored balance and the Staff Wallets screen use.
      setWalletBalance(walletTotals(allExp, { staffId }).balance);
      setLoading(false);
    };

    const unsubs = queries.map((constraint, i) => onSnapshot(
      query(collection(firestore, 'expenses'), constraint),
      (snap) => {
        byQuery[i] = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((d) => d.type === 'spend' || d.type === 'funding' || d.type === 'expense');
        update();
      },
      (err) => {
        console.error('My expenses listener failed:', err);
        setAccessError('Your permissions to view expenses were revoked.');
        setLoading(false);
      },
    ));
    return () => unsubs.forEach((u) => u());
  }, [staffId, email]);

  const chosenCategory = expenseData.category || categoryChoices[0] || '';

  const resetExpenseForm = (dateStr) => {
    setExpenseData(blankExpense(dateStr));
    setExpenseAtOpen(formKey(blankExpense(dateStr)));
    setEditingExpense(null);
  };

  /** The expense's LOCAL calendar day as the date input shows it; '' if unparseable. */
  const expenseDateStr = (expense) => {
    const d = toDate(expense?.timestamp);
    return d.getTime() > 0 ? localKey(d) : '';
  };

  const handleOpenEdit = (expense) => {
    // LOCAL calendar day, never toISOString(): the UTC conversion prefilled expenses
    // recorded between 00:00 and 05:29 IST as the PREVIOUS day, and saving any edit
    // then silently moved the expense back a day in every report.
    const dateStr = expenseDateStr(expense);
    const form = {
      source: expense.source || 'office',
      amount: String(expense.amount ?? ''),
      category: expense.category || '',
      details: expense.details || '',
      date: dateStr,
      file: null // keep the existing attachment unless the user picks a new one
    };
    setExpenseData(form);
    setExpenseAtOpen(formKey(form));
    setEditingExpense(expense);
    setIsLogExpenseOpen(true);
  };

  const closeExpenseModal = () => {
    setIsLogExpenseOpen(false);
    resetExpenseForm(localKey(new Date()));
  };

  const handleLogExpense = async (e) => {
    e.preventDefault();
    if (!expenseData.amount || isSaving) return;
    setIsSaving(true);

    try {
      let attachmentUrl = editingExpense?.attachmentUrl || '';
      if (expenseData.file) {
        let fileToUpload = expenseData.file;
        if (fileToUpload.type.startsWith('image/')) {
          try {
            const options = { maxSizeMB: 0.2, maxWidthOrHeight: 1280, useWebWorker: true };
            fileToUpload = await imageCompression(fileToUpload, options);
          } catch (e) {
            console.warn('Compression failed, using original', e);
          }
        }
        // My receipts folder: my email, or my uid when I sign in with a code (storage.rules).
        const storageRef = ref(storage, `expenses/${enteredByMe}/${Date.now()}_${fileToUpload.name}`);
        const snap = await uploadBytes(storageRef, fileToUpload, { cacheControl: 'public,max-age=31536000' });
        attachmentUrl = await getDownloadURL(snap.ref);
      }

      const today = localKey(new Date());
      const isToday = expenseData.date === today;

      if (editingExpense) {
        // Source/staffId are intentionally left untouched on edit — reassigning a staff_wallet
        // expense to a different staffId is what create's anti-spoofing check exists to prevent,
        // and there's no legitimate reason to change payment source after the fact.
        const newAmount = parseFloat(expenseData.amount);
        const update = {
          amount: newAmount,
          category: chosenCategory,
          details: expenseData.details,
          attachmentUrl
        };
        // Same semantics as the fee-ledger edit modal: only rewrite the timestamp when
        // the user actually changed the date (an amount/typo fix must not reshuffle the
        // expense's position in daily reports), keep the original time of day on the new
        // LOCAL calendar day, and stamp "now" if the stored timestamp was missing/corrupt.
        const originalDateStr = expenseDateStr(editingExpense);
        if (expenseData.date !== originalDateStr) {
          if (expenseData.date) {
            const d = parseISODate(expenseData.date);
            const orig = toDate(editingExpense.timestamp);
            if (orig.getTime() > 0) d.setHours(orig.getHours(), orig.getMinutes(), orig.getSeconds(), orig.getMilliseconds());
            update.timestamp = d;
          } else {
            update.timestamp = serverTimestamp();
          }
        } else if (!originalDateStr) {
          update.timestamp = serverTimestamp();
        }
        await updateDoc(doc(firestore, 'expenses', editingExpense.id), update);

        logAudit({
          action: 'EXPENSE_EDITED',
          module: 'fees_accounting',
          targetId: editingExpense.id,
          targetName: expenseData.details || chosenCategory,
          performedBy: enteredByMe,
          details: {
            amount: { from: editingExpense.amount ?? null, to: newAmount },
            category: { from: editingExpense.category ?? null, to: chosenCategory },
            details: { from: editingExpense.details ?? null, to: expenseData.details }
          }
        });
      } else {
        const payload = {
          source: expenseData.source,
          type: expenseData.source === 'office' ? 'spend' : 'expense',
          amount: parseFloat(expenseData.amount),
          category: chosenCategory,
          details: expenseData.details,
          attachmentUrl: attachmentUrl,
          createdBy: enteredByMe,
          // parseISODate: LOCAL midnight — new Date('YYYY-MM-DD') parses as UTC midnight.
          timestamp: isToday ? serverTimestamp() : parseISODate(expenseData.date)
        };

        // Who entered it, as their staff record; the server stamps it when this is unknown.
        if (staffId) payload.createdByStaffId = staffId;

        if (expenseData.source === 'staff_wallet') {
          payload.staffId = staffId;
          if (email) payload.staffEmail = email;
        }

        const newExpenseRef = await addDoc(collection(firestore, 'expenses'), payload);

        logAudit({
          action: 'EXPENSE_LOGGED',
          module: 'fees_accounting',
          targetId: newExpenseRef.id,
          targetName: expenseData.details || chosenCategory,
          performedBy: enteredByMe,
          details: { source: expenseData.source, amount: payload.amount, category: chosenCategory }
        });
      }

      setIsLogExpenseOpen(false);
      resetExpenseForm(today);
    } catch (err) {
      console.error("Error logging expense:", err);
      notify(editingExpense ? "Failed to save changes. Please try again." : "Failed to log expense. Please try again.", 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteExpense = async (expense) => {
    if (!(await confirm({ message: `Delete this expense${expense.details ? ` ("${expense.details}")` : ''}? This cannot be undone.`, confirmLabel: 'Delete', danger: true }))) return;
    setDeletingId(expense.id);
    try {
      await deleteDoc(doc(firestore, 'expenses', expense.id));
      logAudit({
        action: 'EXPENSE_DELETED',
        module: 'fees_accounting',
        targetId: expense.id,
        targetName: expense.details || expense.category,
        performedBy: enteredByMe,
        details: { source: expense.source, amount: expense.amount, category: expense.category }
      });
    } catch (err) {
      console.error("Error deleting expense:", err);
      notify("Failed to delete expense. You can only delete expenses you personally logged.", 'error');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  if (accessError) {
    return (
      <Alert tone="error" title="Access Denied">{accessError}</Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center shrink-0">
            <Receipt size={28} />
          </div>
          <div>
            <h3 className="text-brand-text-dim text-sm font-bold uppercase tracking-wider mb-1">My Logs</h3>
            <p className="text-2xl font-black text-brand-text">{expenses.length} <span className="text-sm font-medium text-brand-text-dim">entries</span></p>
          </div>
        </div>

          <div className="bg-brand-card border border-brand-card-border p-6 rounded-2xl flex items-center gap-4">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${walletBalance >= 0 ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' : 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400'}`}>
              <Wallet size={28} />
            </div>
            <div>
              <h3 className="text-brand-text-dim text-sm font-bold uppercase tracking-wider mb-1">My Wallet Balance</h3>
              <p className={`text-2xl font-black ${walletBalance >= 0 ? 'text-green-600 dark:text-green-400' : 'text-brand-primary'}`}>
                ₹{walletBalance.toLocaleString()}
              </p>
            </div>
          </div>
      </div>

      <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden relative">
        <div className="p-4 md:p-6 border-b border-brand-card-border flex justify-between items-center bg-black/5 dark:bg-white/5">
          <h2 className="text-lg font-bold text-brand-text">Expense History</h2>
          <Button
            variant="primary" icon={Plus}
            onClick={() => { setEditingExpense(null); setIsLogExpenseOpen(true); }}
          >
            Log Expense
          </Button>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left text-brand-text-dim">
            <thead className="text-xs uppercase bg-brand-bg text-brand-text border-b border-brand-card-border">
              <tr>
                <th className="px-6 py-4">Details</th>
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4">Source</th>
                <th className="px-6 py-4 text-right">Amount</th>
                <th className="px-6 py-4 text-right">Date</th>
                <th className="px-6 py-4 text-right">Receipt</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-6 py-8 text-center text-brand-text-dim">
                    You haven't logged any expenses yet.
                  </td>
                </tr>
              ) : (
                expenses.map((t) => {
                  const { isCredit, dateStr } = describeExpense(t);
                  
                  return (
                    <tr key={t.id} className="border-b border-brand-card-border hover:bg-black/5 dark:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold text-brand-text">{t.details || t.category}</div>
                        {t.source === 'office' && <div className="text-xs opacity-70">Logged for School</div>}
                      </td>
                      <td className="px-6 py-4 font-medium uppercase text-xs tracking-wider">
                        <span className="bg-black/5 dark:bg-white/5 px-2.5 py-1 rounded-md border border-brand-card-border">
                          {t.category || '-'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {t.source === 'staff_wallet' ? (
                          <span className="inline-flex items-center gap-1.5 text-brand-secondary font-medium"><Wallet size={14}/> Wallet</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-brand-primary font-medium"><Building2 size={14}/> School</span>
                        )}
                      </td>
                      <td className={`px-6 py-4 text-right font-bold ${isCredit ? 'text-green-500' : 'text-brand-text'}`}>
                        {isCredit ? '+' : '-'} ₹{(t.amount || 0).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {dateStr}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {t.attachmentUrl ? (
                          <Button
                            variant="ghost" size="sm" icon={ExternalLink}
                            onClick={() => setPreviewImage({ url: t.attachmentUrl, title: t.details || t.category || 'Receipt' })}
                            className="text-blue-600! dark:text-blue-400! hover:text-blue-700!"
                          >
                            View
                          </Button>
                        ) : '-'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {isMine(t) ? (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost" size="icon" icon={Pencil}
                              onClick={() => handleOpenEdit(t)}
                              disabled={deletingId === t.id}
                              title="Edit this expense"
                              aria-label="Edit this expense"
                              className="text-brand-primary! hover:text-brand-primary-hover!"
                            />
                            <Button
                              variant="ghost" size="icon" icon={Trash2}
                              onClick={() => handleDeleteExpense(t)}
                              loading={deletingId === t.id}
                              title="Delete this expense"
                              aria-label="Delete this expense"
                              className="text-red-500! hover:text-red-600!"
                            />
                          </div>
                        ) : '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Phones: one card per expense. */}
        <div className="md:hidden divide-y divide-brand-card-border">
          {expenses.length === 0 ? (
            <EmptyState compact icon={Receipt} title="You haven't logged any expenses yet." />
          ) : expenses.map((t) => {
            const { isCredit, dateStr } = describeExpense(t);
            return (
              <div key={t.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-brand-text text-sm break-words">{t.details || t.category}</div>
                    {t.source === 'office' && <div className="text-xs text-brand-text-dim opacity-70">Logged for School</div>}
                  </div>
                  <div className={`font-bold text-sm whitespace-nowrap ${isCredit ? 'text-green-500' : 'text-brand-text'}`}>
                    {isCredit ? '+' : '-'} ₹{(t.amount || 0).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-2 text-xs text-brand-text-dim flex-wrap">
                  <span className="bg-black/5 dark:bg-white/5 px-2 py-0.5 rounded-md border border-brand-card-border font-medium uppercase tracking-wider text-[10px] break-words">
                    {t.category || '-'}
                  </span>
                  {t.source === 'staff_wallet' ? (
                    <span className="inline-flex items-center gap-1 text-brand-secondary font-medium"><Wallet size={12}/> Wallet</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-brand-primary font-medium"><Building2 size={12}/> School</span>
                  )}
                  <span>{dateStr}</span>
                </div>
                {(t.attachmentUrl || isMine(t)) && (
                  <div className="flex items-center gap-2 mt-2">
                    {t.attachmentUrl && (
                      <Button
                        icon={ExternalLink}
                        onClick={() => setPreviewImage({ url: t.attachmentUrl, title: t.details || t.category || 'Receipt' })}
                        className="min-h-10 px-3 text-blue-600! dark:text-blue-400! hover:text-blue-700!"
                      >
                        Receipt
                      </Button>
                    )}
                    {isMine(t) && (
                      <>
                        <Button
                          icon={Pencil}
                          onClick={() => handleOpenEdit(t)}
                          disabled={deletingId === t.id}
                          title="Edit this expense"
                          className="min-h-10 px-3 text-brand-primary! hover:text-brand-primary-hover!"
                        >
                          Edit
                        </Button>
                        <Button
                          variant="danger" icon={Trash2}
                          onClick={() => handleDeleteExpense(t)}
                          loading={deletingId === t.id}
                          title="Delete this expense"
                          className="min-h-10 px-3"
                        >
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Log Expense Modal */}
      {isLogExpenseOpen && (
        <Modal
          title={editingExpense ? 'Edit Expense' : 'Log New Expense'}
          onClose={closeExpenseModal}
          onSubmit={handleLogExpense}
          dirty={formKey(expenseData) !== expenseAtOpen || !!expenseData.file}
          footer={
            <>
              <Button variant="ghost" onClick={closeExpenseModal} disabled={isSaving}>Cancel</Button>
              <Button type="submit" variant="primary" loading={isSaving}>
                {isSaving ? 'Saving...' : (editingExpense ? "Save Changes" : "Confirm & Log")}
              </Button>
            </>
          }
        >
              <div className="space-y-4">

                <fieldset>
                  <legend className="block text-sm font-bold text-brand-text mb-1.5">Payment Source *</legend>
                  <div className={`grid grid-cols-2 gap-3 ${editingExpense ? 'opacity-60 pointer-events-none' : ''}`}>
                    <label className={`border rounded-lg p-3 cursor-pointer transition-colors flex flex-col gap-1 items-start focus-within:ring-2 focus-within:ring-brand-primary/30 ${expenseData.source === 'office' ? 'border-brand-primary bg-brand-primary/10' : 'border-brand-card-border hover:bg-black/5'}`}>
                      <input type="radio" name="source" value="office" className="sr-only" checked={expenseData.source === 'office'} onChange={() => setExpenseData({...expenseData, source: 'office'})} disabled={!!editingExpense} />
                      <Building2 size={18} className={expenseData.source === 'office' ? 'text-brand-primary' : 'text-brand-text-dim'} />
                      <span className="font-bold text-brand-text text-sm mt-1">School Acct</span>
                      <span className="text-[10px] text-brand-text-dim leading-tight">Paid by school. Logged by {staffName}.</span>
                    </label>
                    <label className={`border rounded-lg p-3 cursor-pointer transition-colors flex flex-col gap-1 items-start focus-within:ring-2 focus-within:ring-brand-primary/30 ${expenseData.source === 'staff_wallet' ? 'border-brand-secondary bg-brand-secondary/10' : 'border-brand-card-border hover:bg-black/5'}`}>
                      <input type="radio" name="source" value="staff_wallet" className="sr-only" checked={expenseData.source === 'staff_wallet'} onChange={() => setExpenseData({...expenseData, source: 'staff_wallet'})} disabled={!!editingExpense} />
                      <Wallet size={18} className={expenseData.source === 'staff_wallet' ? 'text-brand-secondary' : 'text-brand-text-dim'} />
                      <span className="font-bold text-brand-text text-sm mt-1">My Wallet</span>
                      <span className="text-[10px] text-brand-text-dim leading-tight">Paid from my wallet balance.</span>
                    </label>
                  </div>
                  {editingExpense && <p className="text-[11px] text-brand-text-dim mt-1.5">Payment source can't be changed after logging — delete and re-log instead if needed.</p>}
                </fieldset>

                <Field label="Amount (₹) *" labelClassName={LABEL}>
                  <input
                    type="number" required min="1"
                    className={`w-full ${controlClass}`}
                    value={expenseData.amount} onChange={(e) => setExpenseData({...expenseData, amount: e.target.value})}
                  />
                </Field>
                
                <div>
                  {userData?.isAdmin && (
                    <Link to="/settings/expense-categories" className="float-right text-xs font-bold text-brand-primary hover:underline">Manage categories</Link>
                  )}
                  <Field label="Category *" labelClassName={LABEL}>
                    <select
                      required
                      className={`w-full ${controlClass}`}
                      value={chosenCategory} onChange={(e) => setExpenseData({...expenseData, category: e.target.value})}
                    >
                      {withCurrent(categoryChoices, editingExpense?.category).map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </Field>
                </div>
                
                <Field label="Details/Note" labelClassName={LABEL}>
                  <input
                    type="text" placeholder="Brief description of expense"
                    className={`w-full ${controlClass}`}
                    value={expenseData.details} onChange={(e) => setExpenseData({...expenseData, details: e.target.value})}
                  />
                </Field>
                
                <Field label="Date" labelClassName={LABEL}>
                  <input
                    type="date" required
                    className={`w-full ${controlClass}`}
                    value={expenseData.date} onChange={(e) => setExpenseData({...expenseData, date: e.target.value})}
                  />
                </Field>

                <div>
                  <p className={LABEL}>Attach Bill/Receipt (Optional)</p>
                  <div className="border-2 border-dashed border-brand-card-border rounded-lg p-4 flex flex-col items-center justify-center bg-black/5 dark:bg-white/5 relative hover:bg-black/10 transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-brand-primary/30">
                    <input 
                      type="file" accept="image/*,.pdf" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label="Attach Bill/Receipt (Optional)"
                      onChange={(e) => setExpenseData({...expenseData, file: e.target.files[0]})}
                    />
                    <Upload size={24} className="text-brand-text-dim mb-2" />
                    <span className="text-sm font-medium text-brand-text text-center break-all">
                      {expenseData.file
                        ? expenseData.file.name
                        : (editingExpense?.attachmentUrl ? "Receipt already attached — click or drag to replace" : "Click or drag to upload receipt")}
                    </span>
                  </div>
                </div>
              </div>
        </Modal>
      )}

      {/* Receipt preview */}
      {previewImage && (
        <Modal
          size="xl"
          title={previewImage.title}
          onClose={() => setPreviewImage(null)}
          footer={
            <a href={previewImage.url} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'primary' })}>
              Open Original
            </a>
          }
        >
          <div className="flex items-center justify-center min-h-[200px]">
            <img 
              src={previewImage.url} 
              alt={previewImage.title}
              className="max-w-full max-h-[65dvh] object-contain rounded-lg"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
