import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, query, where, addDoc, setDoc, doc, serverTimestamp, deleteDoc, getDoc } from 'firebase/firestore';
import { getDocs } from '../utils/firestoreRead';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { firestore, storage } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Wallet, Search, ArrowUpCircle, ArrowDownCircle, FileText, Upload, Trash2, ExternalLink } from 'lucide-react';
import { logAudit } from '../utils/auditLog';
import { useExpenseCategories } from '../utils/useExpenseCategories';
import { notify, confirm } from '../ui/dialogs';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { EmptyState } from '../ui/Layout';
import { controlClass, buttonClass } from '../ui/styles';
import { walletRows, walletTotals } from '../../../functions/src/shared/wallet.mjs';
import imageCompression from 'browser-image-compression';

export default function FeesStaffWallets() {
  const { userData, currentUser } = useAuth();
  const { pickable: categoryChoices } = useExpenseCategories();
  const [staff, setStaff] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modals state
  const [showModal, setShowModal] = useState(null); // 'credit' | 'debit' | 'statement' | null
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [walletAmount, setWalletAmount] = useState('');
  const [walletCategory, setWalletCategory] = useState('');
  const [walletDetails, setWalletDetails] = useState('');
  const [walletFile, setWalletFile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [isImageLoading, setIsImageLoading] = useState(true);

  const isAdmin = userData?.isAdmin;
  const feesPerms = userData?.permissions?.fees_accounting || {};
  const canViewAll = isAdmin || feesPerms.exp_all;
  const currentUserEmail = currentUser?.email?.toLowerCase();


  useEffect(() => {
    if (previewImage) setIsImageLoading(true);
  }, [previewImage]);

  useEffect(() => {
    async function fetchData() {
      try {
        // 1. Fetch Staff
        const staffList = [];
        const staffSnap = await getDocs(collection(firestore, 'staff'));
        staffSnap.forEach(doc => staffList.push({ id: doc.id, ...doc.data() }));
        
        // 2. Wallet Configs removed since all staff have wallets

        // 3. Fetch Wallet Transactions
        let expList = [];
        const expQuery = query(
          collection(firestore, 'expenses'),
          where('source', '==', 'staff_wallet')
        );
        const expSnap = await getDocs(expQuery);
        expSnap.forEach(doc => expList.push({ id: doc.id, ...doc.data() }));
        
        setStaff(staffList);
        setExpenses(expList);
      } catch (err) {
        console.error("Error fetching staff wallets:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  // The one wallet rule (shared/wallet.mjs): rows by staffId, the same rule the stored
  // balance and My Expenses use.
  const getStaffWalletTotals = (staffId) => walletTotals(expenses, { staffId });

  const hasStaffWallet = (staffId) => true;

  const handleWalletAction = async (type) => {
    if (!selectedStaff || !walletAmount || !walletCategory) return;
    setIsProcessing(true);
    try {
      let fileUrl = '';
      if (type === 'debit' && walletFile) {
        let fileToUpload = walletFile;
        if (fileToUpload.type.startsWith('image/')) {
          try {
            const options = { maxSizeMB: 0.2, maxWidthOrHeight: 1280, useWebWorker: true };
            fileToUpload = await imageCompression(fileToUpload, options);
          } catch (e) {
            console.warn('Compression failed, using original', e);
          }
        }
        const fileRef = ref(storage, `fees/staff_wallet/${Date.now()}_${fileToUpload.name}`);
        const snapshot = await uploadBytes(fileRef, fileToUpload, { cacheControl: 'public,max-age=31536000' });
        fileUrl = await getDownloadURL(snapshot.ref);
      }

      const sObj = staff.find(s => s.id === selectedStaff);
      const newTx = {
        source: 'staff_wallet',
        type: type === 'credit' ? 'funding' : 'expense',
        staffId: selectedStaff,
        staffEmail: (sObj?.email || '').toLowerCase(),
        amount: parseFloat(walletAmount),
        category: walletCategory,
        details: walletDetails,
        fileUrl,
        createdBy: currentUserEmail,
        timestamp: serverTimestamp()
      };
      // Who entered it (the person funding or debiting), not whose wallet it is.
      if (userData?.staffId) newTx.createdByStaffId = userData.staffId;
      
      const newTxRef = await addDoc(collection(firestore, 'expenses'), newTx);
      setExpenses([...expenses, { ...newTx, timestamp: new Date() }]);

      logAudit({
        action: type === 'credit' ? 'WALLET_FUNDED' : 'WALLET_DEBITED',
        module: 'fees_accounting',
        targetId: newTxRef.id,
        targetName: sObj?.name || newTx.staffEmail || selectedStaff,
        performedBy: currentUserEmail,
        details: { staffId: selectedStaff, staffEmail: newTx.staffEmail, amount: newTx.amount, category: walletCategory, details: walletDetails }
      });

      closeModal();
    } catch (err) {
      console.error(err);
      notify("Failed to process transaction.", 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteTx = async (txId) => {
    if (!(await confirm({ message: "Are you sure you want to undo/delete this transaction? This will revert the wallet balance.", confirmLabel: 'Delete', danger: true }))) return;
    const tx = expenses.find(e => e.id === txId);
    try {
      await deleteDoc(doc(firestore, 'expenses', txId));
      setExpenses(expenses.filter(e => e.id !== txId));

      logAudit({
        action: 'WALLET_TRANSACTION_UNDONE',
        module: 'fees_accounting',
        targetId: txId,
        targetName: (staff.find(s => s.id === tx?.staffId)?.name) || tx?.staffEmail || tx?.category || txId,
        performedBy: currentUserEmail,
        details: { staffId: tx?.staffId || null, staffEmail: tx?.staffEmail || null, amount: tx?.amount ?? null, type: tx?.type || null, category: tx?.category || null }
      });
    } catch (err) {
      console.error(err);
      notify("Failed to delete transaction.", 'error');
    }
  };

  // People marked as left (status 'left'; a missing status means active) drop out of the list
  // once their wallet is settled. Until then they stay, so money still owed isn't hidden.
  const filteredStaff = staff.filter(s => {
    if (s.status === 'left' && getStaffWalletTotals(s.id).balance === 0) return false;
    return (s.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
           (s.designation || '').toLowerCase().includes(searchTerm.toLowerCase());
  }).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const closeModal = () => {
    setShowModal(null);
    setSelectedStaff(null);
    setWalletAmount('');
    setWalletCategory('');
    setWalletDetails('');
    setWalletFile(null);
  };

  if (loading) {
    return <CenteredSpinner />;
  }

  const statementTxs = selectedStaff && showModal === 'statement' 
    ? walletRows(expenses, { staffId: selectedStaff }).sort((a, b) => {
        const d1 = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
        const d2 = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp);
        return d2 - d1;
      })
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="bg-brand-card border border-brand-card-border p-4 rounded-xl shadow-sm flex items-center gap-4 min-w-[250px]">
          <div className="w-12 h-12 rounded-full bg-brand-secondary/10 text-brand-secondary flex items-center justify-center">
            <Wallet size={24} />
          </div>
          <div>
            <div className="text-sm font-bold text-brand-text-dim uppercase">Managed Staff Wallets</div>
            <div className="text-2xl font-black text-brand-text">{filteredStaff.length}</div>
          </div>
        </div>
        
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
            <input 
              type="text" 
              placeholder="Search staff..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search staff"
              className={`w-full ${controlClass} pl-9`}
            />
          </div>
          
        </div>
      </div>

      <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left text-brand-text-dim">
            <thead className="text-xs uppercase bg-black/5 dark:bg-white/5 text-brand-text">
              <tr>
                <th className="px-6 py-4">Staff Member</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Total Credits</th>
                <th className="px-6 py-4">Total Expenses</th>
                <th className="px-6 py-4">Current Balance</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center text-brand-text-dim">
                    No staff wallets found.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((s) => {
                  const hasWallet = hasStaffWallet(s.id);
                  const totals = getStaffWalletTotals(s.id);
                  return (
                    <tr key={s.id} className="border-b border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4 font-bold text-brand-text">
                        {s.name}{s.status === 'left' && <span className="ml-2 text-[10px] uppercase tracking-wide font-bold text-red-600 dark:text-red-400">Left</span>}
                      </td>
                      <td className="px-6 py-4">{s.designation || 'N/A'}</td>
                      <td className="px-6 py-4 text-green-600 dark:text-green-500 font-medium">₹{totals.credits.toLocaleString('en-IN')}</td>
                      <td className="px-6 py-4 text-brand-primary font-medium">₹{totals.debits.toLocaleString('en-IN')}</td>
                      <td className="px-6 py-4">
                          <span className={`font-black ${totals.balance >= 0 ? 'text-green-600 dark:text-green-500' : 'text-brand-primary'}`}>
                            ₹{totals.balance.toLocaleString('en-IN')}
                          </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="icon" icon={ArrowUpCircle} onClick={() => { setSelectedStaff(s.id); setShowModal('credit'); }} className="text-brand-secondary! hover:bg-brand-secondary/10!" title="Add Credit" aria-label={`Add credit for ${s.name}`} />
                              <Button variant="ghost" size="icon" icon={ArrowDownCircle} onClick={() => { setSelectedStaff(s.id); setShowModal('debit'); }} className="text-brand-primary! hover:bg-brand-primary/10!" title="Log Expense" aria-label={`Log expense for ${s.name}`} />
                              <Button variant="ghost" size="icon" icon={FileText} onClick={() => { setSelectedStaff(s.id); setShowModal('statement'); }} title="View Statement" aria-label={`View statement for ${s.name}`} />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Phones: one card per staff wallet. */}
        <div className="md:hidden divide-y divide-brand-card-border">
          {filteredStaff.length === 0 ? (
            <EmptyState compact icon={Wallet} title="No staff wallets found." />
          ) : filteredStaff.map((s) => {
            const totals = getStaffWalletTotals(s.id);
            return (
              <div key={s.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-brand-text text-sm break-words">{s.name}{s.status === 'left' && <span className="ml-2 text-[10px] uppercase tracking-wide font-bold text-red-600 dark:text-red-400">Left</span>}</div>
                    <div className="text-xs text-brand-text-dim break-words">{s.designation || 'N/A'}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-black text-sm ${totals.balance >= 0 ? 'text-green-600 dark:text-green-500' : 'text-brand-primary'}`}>
                      ₹{totals.balance.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] uppercase text-brand-text-dim">Balance</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 mt-1 text-xs text-brand-text-dim flex-wrap">
                  <span>Credits <span className="text-green-600 dark:text-green-500 font-medium">₹{totals.credits.toLocaleString('en-IN')}</span></span>
                  <span>Expenses <span className="text-brand-primary font-medium">₹{totals.debits.toLocaleString('en-IN')}</span></span>
                </div>
                <div className="flex gap-2 mt-2">
                  <Button size="sm" icon={ArrowUpCircle} onClick={() => { setSelectedStaff(s.id); setShowModal('credit'); }} className="flex-1 min-h-10 text-brand-secondary! hover:bg-brand-secondary/10!" title="Add Credit">
                    Credit
                  </Button>
                  <Button size="sm" icon={ArrowDownCircle} onClick={() => { setSelectedStaff(s.id); setShowModal('debit'); }} className="flex-1 min-h-10 text-brand-primary! hover:bg-brand-primary/10!" title="Log Expense">
                    Expense
                  </Button>
                  <Button size="sm" icon={FileText} onClick={() => { setSelectedStaff(s.id); setShowModal('statement'); }} className="flex-1 min-h-10 text-brand-text-dim!" title="View Statement">
                    Statement
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {showModal === 'statement' && (
        <Modal
          title="Wallet Statement"
          subtitle={staff.find(s => s.id === selectedStaff)?.name}
          onClose={closeModal}
        >
                  {statementTxs.length === 0 ? <EmptyState compact icon={FileText} title="No transactions found." /> : (
                    <div className="space-y-4">
                      {statementTxs.map(tx => {
                        const date = tx.timestamp?.toDate ? tx.timestamp.toDate() : new Date(tx.timestamp);
                        const isCredit = tx.type === 'funding';
                        return (
                          <div key={tx.id} className="flex justify-between items-center gap-2 border-b border-brand-card-border pb-3">
                            <div className="flex-1 min-w-0 pr-2">
                              <div className="font-bold text-sm text-brand-text mb-1 break-words">{tx.details || tx.category}</div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="bg-black/5 dark:bg-white/5 text-brand-text-dim px-2 py-0.5 rounded text-xs font-medium border border-brand-card-border">
                                  {tx.category || 'General'}
                                </span>
                                <span className="text-xs text-brand-text-dim">{date.toLocaleDateString()}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <div className={`font-black whitespace-nowrap mr-1 ${isCredit ? 'text-green-500' : 'text-brand-primary'}`}>
                                {isCredit ? '+' : '-'} ₹{(tx.amount || 0).toLocaleString()}
                              </div>
                              {tx.attachmentUrl && (
                                <Button
                                  variant="ghost" size="sm" icon={ExternalLink}
                                  onClick={() => setPreviewImage({ url: tx.attachmentUrl, title: tx.details || tx.category || 'Bill' })}
                                  className="font-bold text-brand-primary! hover:text-brand-primary-hover!"
                                  title="View Bill"
                                >
                                  Bill
                                </Button>
                              )}
                              {(isAdmin || userData?.permissions?.fees_accounting?.trans_delete) && (
                                <Button variant="ghost" size="icon" icon={Trash2} onClick={() => handleDeleteTx(tx.id)} className="hover:text-red-500!" title="Delete Transaction" aria-label="Delete transaction" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
        </Modal>
      )}

      {(showModal === 'credit' || showModal === 'debit') && (
        <Modal
          icon={showModal === 'credit' ? ArrowUpCircle : ArrowDownCircle}
          title={showModal === 'credit' ? 'Credit Staff Wallet' : 'Log Wallet Expense'}
          onClose={closeModal}
          dirty={!!(walletAmount || walletCategory || walletDetails || walletFile)}
          footer={
            <>
              <Button variant="ghost" onClick={closeModal}>Cancel</Button>
              <Button variant="primary" onClick={() => handleWalletAction(showModal)} disabled={!walletAmount || !walletCategory} loading={isProcessing}>
                {isProcessing ? 'Processing...' : `Confirm ${showModal === 'credit' ? 'Credit' : 'Expense'}`}
              </Button>
            </>
          }
        >
                <div className="space-y-4">
                  <div>
                    <label htmlFor="wallet-amount" className="block mb-1 text-[10px] font-bold uppercase tracking-wider text-brand-text-dim">Amount</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim font-medium">₹</span>
                      <input id="wallet-amount" type="number" value={walletAmount} onChange={e => setWalletAmount(e.target.value)} className={`w-full ${controlClass} pl-8`} placeholder="0.00" />
                    </div>
                  </div>
                  
                  <Field label="Category">
                    <select value={walletCategory} onChange={e => setWalletCategory(e.target.value)} className={`w-full ${controlClass}`}>
                      <option value="">Select Category</option>
                      {showModal === 'credit' ? (
                        <><option value="Monthly Advance">Monthly Advance</option><option value="Reimbursement">Reimbursement</option><option value="Special Allowance">Special Allowance</option></>
                      ) : (
                        categoryChoices.map(n => <option key={n} value={n}>{n}</option>)
                      )}
                    </select>
                  </Field>
                  
                  <Field label="Details">
                    <textarea rows={2} value={walletDetails} onChange={e => setWalletDetails(e.target.value)} className={`w-full ${controlClass} resize-none`} placeholder="Enter transaction details..." />
                  </Field>
                  
                  {showModal === 'debit' && (
                    <div>
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-brand-text-dim">Bill / Receipt</p>
                      <label className="border-2 border-dashed border-brand-card-border hover:border-brand-primary/50 rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition-colors bg-black/5 dark:bg-white/5 focus-within:ring-2 focus-within:ring-brand-primary/30">
                        {walletFile ? (
                          <div className="text-center">
                            <FileText size={24} className="mx-auto text-brand-primary mb-2" />
                            <span className="text-sm font-medium text-brand-text break-all">{walletFile.name}</span>
                          </div>
                        ) : (
                          <>
                            <Upload size={24} className="text-brand-text-dim mb-2" />
                            <span className="text-sm font-medium text-brand-text">Click to upload bill image</span>
                          </>
                        )}
                        <input type="file" accept="image/*,.pdf" className="sr-only" onChange={(e) => e.target.files[0] && setWalletFile(e.target.files[0])} />
                      </label>
                    </div>
                  )}
                </div>
        </Modal>
      )}

      {/* Bill preview, over the statement. */}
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
          <div className="flex items-center justify-center relative min-h-[200px]">
            {isImageLoading && (
              <div className="absolute inset-0 flex items-center justify-center z-10">
                <div className="animate-spin rounded-full h-10 w-10 border-4 border-brand-primary/20 border-t-brand-primary"></div>
              </div>
            )}
            <img 
              src={previewImage.url} 
              alt={previewImage.title}
              onLoad={() => setIsImageLoading(false)}
              className={`max-w-full max-h-[65dvh] object-contain rounded-lg transition-opacity duration-300 ${isImageLoading ? 'opacity-0' : 'opacity-100'}`}
              loading="lazy"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
