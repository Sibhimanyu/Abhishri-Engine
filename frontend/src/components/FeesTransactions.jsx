import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, collectionGroup } from 'firebase/firestore';
import { getDocs } from '../utils/firestoreRead';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Search, ArrowUpRight, ArrowDownRight, ExternalLink, RefreshCw, Briefcase, ListX } from 'lucide-react';
import { classifyIncomeTx } from '../utils/reportUtils';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Segmented from '../ui/Segmented';
import { EmptyState } from '../ui/Layout';
import { controlClass, buttonClass } from '../ui/styles';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'incoming', label: 'Credit' },
  { value: 'outgoing', label: 'Debit' },
  { value: 'wallet', label: 'Wallets' },
];

// One transaction's icon, colours, title and amount sign, shared by the table (wide
// screens) and the cards (phones).
function describeTx(t) {
  let Icon, iconColor, amountColor, title, subtitle, badgeText, amountPrefix;
  
  if (t.isWallet) {
    const isFunding = t.type === 'funding';
    Icon = isFunding ? RefreshCw : Briefcase;
    iconColor = isFunding ? 'text-blue-500 bg-blue-100 dark:bg-blue-900/30' : 'text-orange-500 bg-orange-100 dark:bg-orange-900/30';
    amountColor = isFunding ? 'text-blue-500 dark:text-blue-400' : 'text-orange-500 dark:text-orange-400';
    title = `Wallet: ${t.staffName || 'Staff'}`;
    subtitle = t.details || t.description || (isFunding ? 'Internal Transfer' : 'Wallet Expense');
    badgeText = isFunding ? 'WALLET FUND' : 'WALLET SPEND';
    amountPrefix = isFunding ? '+' : '-'; 
  } else if (t.masterType === 'incoming') {
    const isVoid = t.type === 'void' || t.amount < 0;
    const isDiscount = t.type === 'discount';
    Icon = isVoid ? ArrowUpRight : (isDiscount ? ArrowUpRight : ArrowDownRight);
    iconColor = isVoid ? 'text-red-500 bg-red-100 dark:bg-red-900/30' : (isDiscount ? 'text-purple-500 bg-purple-100 dark:bg-purple-900/30' : 'text-green-600 bg-green-100 dark:bg-green-900/30');
    amountColor = isVoid ? 'text-red-500' : (isDiscount ? 'text-purple-500' : 'text-green-600 dark:text-green-400');
    title = t.studentName || 'Anonymous Payment';
    subtitle = t.description || (isDiscount ? 'Fee Concession' : 'General Fees');
    badgeText = isVoid ? 'VOIDED' : (isDiscount ? 'CONCESSION' : (t.method || 'Cash'));
    amountPrefix = isVoid ? '' : (isDiscount ? '-' : '+');
  } else {
    Icon = ArrowUpRight;
    iconColor = 'text-red-600 bg-red-100 dark:bg-red-900/30';
    amountColor = 'text-brand-text';
    title = t.category || 'General Expense';
    subtitle = t.description || t.details || t.createdBy || '-';
    badgeText = 'SCHOOL EXP';
    amountPrefix = '-';
  }

  const dateStr = t.timestamp?.toDate ? t.timestamp.toDate().toLocaleDateString() : new Date(t.timestamp || Date.now()).toLocaleDateString();
  return { Icon, iconColor, amountColor, title, subtitle, badgeText, amountPrefix, dateStr };
}

export default function FeesTransactions() {
  const { currentUser, userData } = useAuth();
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all', 'incoming', 'outgoing', 'wallet'
  
  const [previewImage, setPreviewImage] = useState(null);
  const [isImageLoading, setIsImageLoading] = useState(true);
  const [previewTx, setPreviewTx] = useState(null);

  const isAdmin = userData?.isAdmin;
  const feesPerms = userData?.permissions?.fees_accounting || {};
  
  const canViewIncoming = isAdmin || feesPerms === true || feesPerms.view === true || feesPerms.ledger === true;
  const canViewAllExp = isAdmin || feesPerms === true || feesPerms.exp_all === true;

  useEffect(() => {
    if (previewImage) setIsImageLoading(true);
  }, [previewImage]);

  useEffect(() => {
    if (!currentUser) return;

    let unsubTransactions = null;
    let unsubExpenses = null;

    const staffMap = {};
    const staffEmailMap = {};
    const studentMap = {};
    const allTxns = new Map();

    const updateState = () => {
      const sorted = Array.from(allTxns.values()).sort((a, b) => {
        const tA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp || 0);
        const tB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp || 0);
        return tB - tA;
      });
      setTransactions(sorted);
    };

    const init = async () => {
      setLoading(true);
      try {
        const [staffSnap, studentSnap] = await Promise.all([
          getDocs(collection(firestore, 'staff')),
          getDocs(collection(firestore, 'students'))
        ]);

        staffSnap.forEach(s => {
          const data = s.data();
          const fullName = data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim();
          staffMap[s.id] = fullName;
          if (data.email) staffEmailMap[data.email.toLowerCase()] = fullName;
        });

        studentSnap.forEach(s => {
          const data = s.data();
          studentMap[s.id] = data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim();
        });

        // Fee collection listener
        if (canViewIncoming) {

        unsubTransactions = onSnapshot(collectionGroup(firestore, 'transactions'), (snap) => {
            snap.docChanges().forEach(change => {
              if (change.type === 'removed') {
                allTxns.delete(`in-${change.doc.id}`);
              } else {
                const data = change.doc.data();
                // Shared classifier so this screen can never drift from the Reports tab.
                if (classifyIncomeTx(data) === 'discount') {
                  return; // Exclude discounts from the global financial ledger
                }
                allTxns.set(`in-${change.doc.id}`, {
                  ...data,
                  id: `in-${change.doc.id}`,
                  masterType: 'incoming',
                  studentName: data.studentName || studentMap[data.studentId] || `Anonymous (ID: ${data.studentId || '?'})`
                });
              }
            });
            updateState();
          });
        }

        // Expenses / Wallets listener
        if (canViewAllExp) {
          unsubExpenses = onSnapshot(collection(firestore, 'expenses'), (snap) => {
            snap.docChanges().forEach(change => {
              if (change.type === 'removed') {
                allTxns.delete(`out-${change.doc.id}`);
              } else {
                const data = change.doc.data();
                if (data.type === 'spend' || data.type === 'funding' || data.type === 'expense') {
                  const isWallet = data.source === 'staff_wallet';
                  let staffName = 'Staff Member';
                  if (data.staffId && staffMap[data.staffId]) {
                    staffName = staffMap[data.staffId];
                  } else if (data.staffEmail && staffEmailMap[data.staffEmail.toLowerCase()]) {
                    staffName = staffEmailMap[data.staffEmail.toLowerCase()];
                  } else if (data.createdBy && staffEmailMap[data.createdBy.toLowerCase()]) {
                    staffName = staffEmailMap[data.createdBy.toLowerCase()];
                  } else if (data.staffEmail) {
                    staffName = data.staffEmail.split('@')[0];
                  } else if (data.createdBy) {
                    staffName = data.createdBy.split('@')[0];
                  }

                  allTxns.set(`out-${change.doc.id}`, {
                    ...data,
                    id: `out-${change.doc.id}`,
                    masterType: 'outgoing',
                    isWallet: isWallet,
                    staffName: staffName
                  });
                }
              }
            });
            updateState();
          });
        }
        
        setLoading(false);
      } catch (err) {
        console.error("Error initializing transactions view:", err);
        setLoading(false);
      }
    };

    init();

    return () => {
      if (unsubTransactions) unsubTransactions();
      if (unsubExpenses) unsubExpenses();
    };
  }, [currentUser, canViewIncoming, canViewAllExp]);

  if (loading && transactions.length === 0) {
    return (
      <CenteredSpinner />
    );
  }

  const filtered = transactions.filter(t => {
    if (filterType === 'incoming' && t.masterType !== 'incoming') return false;
    if (filterType === 'outgoing' && t.masterType !== 'outgoing') return false;
    if (filterType === 'wallet' && !t.isWallet) return false;

    const searchTarget = (
      (t.studentName || '') + ' ' + 
      (t.staffName || '') + ' ' + 
      (t.description || '') + ' ' + 
      (t.method || '') + ' ' + 
      (t.category || '') + ' ' + 
      (t.createdBy || '')
    ).toLowerCase();
    
    return searchTarget.includes(searchTerm.toLowerCase());
  });

  return (
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden relative">
      <div className="p-4 md:p-6 border-b border-brand-card-border flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-black/5 dark:bg-white/5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
            <input 
              type="text" placeholder="Search transactions..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search transactions"
              className={`${controlClass} pl-9 w-full`}
            />
          </div>
          <Segmented options={FILTERS} value={filterType} onChange={setFilterType} ariaLabel="Which transactions" />
        </div>
        <div className="text-sm font-medium text-brand-text-dim">
          {filtered.length} entries found
        </div>
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm text-left text-brand-text-dim">
          <thead className="text-xs uppercase bg-brand-bg text-brand-text border-b border-brand-card-border">
            <tr>
              <th className="px-6 py-4">Details</th>
              <th className="px-6 py-4">Category</th>
              <th className="px-6 py-4 text-right">Amount</th>
              <th className="px-6 py-4 text-right">Date</th>
              <th className="px-6 py-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="5" className="px-6 py-12 text-center text-brand-text-dim">
                  No transactions found.
                </td>
              </tr>
            ) : (
              filtered.map((t) => {
                const { Icon, iconColor, amountColor, title, subtitle, badgeText, amountPrefix, dateStr } = describeTx(t);

                return (
                  <tr key={t.id} className="border-b border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${iconColor}`}>
                        <Icon size={16} />
                      </div>
                      <div>
                        <div className="font-medium text-brand-text capitalize">{title}</div>
                        <div className="text-xs opacity-70">{subtitle}</div>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-medium uppercase text-xs tracking-wider">
                      <span className="bg-black/5 dark:bg-white/5 px-2.5 py-1 rounded-md border border-brand-card-border">
                        {badgeText || '-'}
                      </span>
                    </td>
                    <td className={`px-6 py-4 text-right font-bold ${amountColor}`}>
                      {amountPrefix} ₹ {(Math.abs(t.amount || 0)).toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-right">
                      {dateStr}
                    </td>
                    <td className="px-6 py-4 text-right flex items-center justify-end gap-3">
                      {t.masterType === 'incoming' && (
                        <Button variant="ghost" size="sm" icon={ExternalLink} onClick={() => setPreviewTx(t)} className="text-brand-primary! hover:text-brand-primary-hover!">
                          View
                        </Button>
                      )}
                      {t.masterType === 'outgoing' && (t.attachmentUrl || t.fileUrl) && (
                        <Button
                          variant="ghost" size="sm" icon={ExternalLink}
                          onClick={() => setPreviewImage({ url: t.attachmentUrl || t.fileUrl, title: t.category || 'Bill' })}
                          className="text-blue-600! dark:text-blue-400! hover:text-blue-700!"
                        >
                          Bill
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per transaction. */}
      <div className="md:hidden divide-y divide-brand-card-border">
        {filtered.length === 0 ? (
          <EmptyState compact icon={ListX} title="No transactions found." />
        ) : filtered.map((t) => {
          const { Icon, iconColor, amountColor, title, subtitle, badgeText, amountPrefix, dateStr } = describeTx(t);
          return (
            <div key={t.id} className="px-4 py-3 flex items-start gap-3">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${iconColor}`}>
                <Icon size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="font-medium text-brand-text capitalize text-sm leading-snug">{title}</div>
                  <div className={`font-bold text-sm whitespace-nowrap ${amountColor}`}>{amountPrefix} ₹ {(Math.abs(t.amount || 0)).toLocaleString()}</div>
                </div>
                <div className="text-xs text-brand-text-dim mt-0.5 break-words">{subtitle}</div>
                <div className="flex items-center gap-2 mt-2 text-xs text-brand-text-dim flex-wrap">
                  <span className="bg-black/5 dark:bg-white/5 px-2 py-0.5 rounded-md border border-brand-card-border font-medium uppercase tracking-wider text-[10px]">{badgeText || '-'}</span>
                  <span>{dateStr}</span>
                  <span className="ml-auto flex items-center gap-2 text-sm">
                  {t.masterType === 'incoming' && (
                    <Button variant="ghost" icon={ExternalLink} onClick={() => setPreviewTx(t)} className="min-h-10 -my-2.5 text-brand-primary! hover:text-brand-primary-hover!">
                      View
                    </Button>
                  )}
                  {t.masterType === 'outgoing' && (t.attachmentUrl || t.fileUrl) && (
                    <Button
                      variant="ghost" icon={ExternalLink}
                      onClick={() => setPreviewImage({ url: t.attachmentUrl || t.fileUrl, title: t.category || 'Bill' })}
                      className="min-h-10 -my-2.5 text-blue-600! dark:text-blue-400! hover:text-blue-700!"
                    >
                      Bill
                    </Button>
                  )}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bill preview */}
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
            />
          </div>
        </Modal>
      )}

      {/* Transaction Details Modal */}
      {previewTx && (
        <Modal
          size="sm"
          title="Transaction Receipt"
          onClose={() => setPreviewTx(null)}
          footer={<Button variant="primary" onClick={() => setPreviewTx(null)}>Close</Button>}
        >
            <div className="space-y-4 text-sm">
              <div className="flex justify-between gap-3 border-b border-brand-card-border pb-2">
                <span className="text-brand-text-dim font-medium">Student Name:</span>
                <span className="font-bold text-brand-text text-right">{previewTx.studentName || 'Unknown'}</span>
              </div>
              <div className="flex justify-between gap-3 border-b border-brand-card-border pb-2">
                <span className="text-brand-text-dim font-medium">Amount:</span>
                <span className="font-black text-green-500">₹{(Math.abs(previewTx.amount || 0)).toLocaleString()}</span>
              </div>
              <div className="flex justify-between gap-3 border-b border-brand-card-border pb-2">
                <span className="text-brand-text-dim font-medium">Date:</span>
                <span className="font-bold text-brand-text text-right">{previewTx.timestamp?.toDate ? previewTx.timestamp.toDate().toLocaleString() : new Date(previewTx.timestamp).toLocaleString()}</span>
              </div>
              <div className="flex justify-between gap-3 border-b border-brand-card-border pb-2">
                <span className="text-brand-text-dim font-medium">Method:</span>
                <span className="font-bold text-brand-text">{previewTx.method || 'Cash'}</span>
              </div>
              <div className="flex justify-between gap-3 border-b border-brand-card-border pb-2">
                <span className="text-brand-text-dim font-medium">Description:</span>
                <span className="font-bold text-brand-text text-right max-w-[200px] break-words">{previewTx.description || previewTx.category || 'Fee Payment'}</span>
              </div>
            </div>
        </Modal>
      )}
    </div>
  );
}
