import { CenteredSpinner } from './Spinner';
import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, doc, getDocs, setDoc, collectionGroup } from 'firebase/firestore';
import { firestore } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { feeAccess } from '../utils/feeAccess';
import { Search, ChevronRight, CheckCircle2, AlertCircle, CircleSlash2 } from 'lucide-react';
import { isDiscontinued, isOnRolls } from '../utils/reportUtils';
import { Routes, Route, useNavigate, useParams } from 'react-router-dom';
import StudentLedgerView from './StudentLedgerView';

const StudentLedgerViewWrapper = ({ wing }) => {
  const { studentId } = useParams();
  const navigate = useNavigate();
  return <StudentLedgerView studentId={studentId} wing={wing} onBack={() => navigate('..', { relative: 'path' })} />;
};

// The status label, shared by the table (wide screens) and the cards (phones).
function StatusLabel({ student }) {
  if (student.status === 'unconfigured') {
    return <span className="inline-flex items-center gap-1 text-brand-text-dim font-medium"><AlertCircle size={16} /> Missing Setup</span>;
  }
  if (student.status === 'clear') {
    return <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 font-medium"><CheckCircle2 size={16} /> Clear</span>;
  }
  if (student.status === 'ahead') {
    return <span className="inline-flex items-center gap-1 text-brand-secondary font-medium"><CheckCircle2 size={16} /> Ahead</span>;
  }
  return <span className="inline-flex items-center gap-1 text-red-500 font-medium"><AlertCircle size={16} /> Due</span>;
}

export default function FeesLedger({ wing }) {
  const { userData } = useAuth();
  const navigate = useNavigate();
  const { canSeeTotals } = feeAccess(userData?.permissions?.fees_accounting, userData?.isAdmin || userData?.role === 'admin');
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  // Leavers stay in the ledger by default: a student can discontinue owing money, and
  // hiding them would hide the arrears. This only drops the ones already settled.
  const [hideSettledLeavers, setHideSettledLeavers] = useState(true);

  useEffect(() => {
    setLoading(true);

    const unsubscribe = onSnapshot(collection(firestore, 'students'), (snapshot) => {
      const studentList = [];
      snapshot.forEach(d => {
        const s = d.data();
        const sType = s.programType || s.studentType || 'preschool';
        if (wing && sType !== wing) return;

        const f = s.financialSummary || {};

        let status = f.status || 'unconfigured';

        studentList.push({
          id: d.id,
          name: s.name || 'Unknown',
          status: status,
          discontinued: isDiscontinued(s),
          // Already gone (exit date passed), as opposed to serving out notice.
          departed: !isOnRolls(s),
          dueNow: f.dueNow || 0,
          aheadBy: f.aheadBy || 0,
          discount: f.totalDiscounted || 0,
          annualRemaining: f.annualRemaining || 0
        });
      });

      studentList.sort((a, b) => a.name.localeCompare(b.name));
      setStudents(studentList);
      setLoading(false);
    }, (error) => {
      console.error("Error loading fees ledger:", error);
      setLoading(false);
    });

    return () => {
      unsubscribe();
    };
  }, [wing]);

  if (loading) {
    return (
      <CenteredSpinner />
    );
  }

  const filtered = students.filter(s => {
    if (hideSettledLeavers && s.departed && s.dueNow <= 0) return false;
    return s.name.toLowerCase().includes(searchTerm.toLowerCase());
  });
  const hiddenLeavers = students.filter(s => s.departed && s.dueNow <= 0).length;

  return (
    <Routes>
      <Route path="/" element={
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden">
      {/* Controls */}
      <div className="p-4 md:p-6 border-b border-brand-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-black/5 dark:bg-white/5">
        <div className="relative w-full sm:w-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
          <input 
            type="text" placeholder="Search students..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
            className="bg-brand-bg border border-brand-card-border rounded-md py-1.5 pl-9 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary w-full sm:w-64 text-brand-text"
          />
        </div>
        <div className="flex items-center gap-4">
          {hiddenLeavers > 0 && (
            <label className="flex items-center gap-2 text-sm text-brand-text-dim cursor-pointer">
              <input
                type="checkbox"
                checked={hideSettledLeavers}
                onChange={(e) => setHideSettledLeavers(e.target.checked)}
                className="w-4 h-4 text-brand-primary rounded focus:ring-brand-primary"
              />
              Hide {hiddenLeavers} settled discontinued
            </label>
          )}
          <div className="text-sm font-medium text-brand-text-dim">
            {filtered.length} Students found
          </div>
        </div>
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm text-left text-brand-text-dim">
          <thead className="text-xs uppercase bg-brand-bg text-brand-text border-b border-brand-card-border">
            <tr>
              <th className="px-6 py-4">Student Name</th>
              <th className="px-6 py-4">Status</th>
              <th className="px-6 py-4 text-right">Due Now</th>
              <th className="px-6 py-4 text-right">Ahead By</th>
              {canSeeTotals && <th className="px-6 py-4 text-right">Concession</th>}
              {canSeeTotals && <th className="px-6 py-4 text-right">Annual Remaining</th>}
              <th className="px-6 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canSeeTotals ? 7 : 5} className="px-6 py-8 text-center text-brand-text-dim">
                  No students found.
                </td>
              </tr>
            ) : (
              filtered.map(student => (
                <tr 
                  key={student.id} 
                  onClick={() => navigate(student.id)}
                  className="border-b border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors group cursor-pointer"
                >
                  <td className="px-6 py-4 font-medium text-brand-text">
                    <span className="flex items-center gap-2">
                      {student.name}
                      {student.discontinued && (
                        <span title="Discontinued" className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full">
                          <CircleSlash2 size={11} /> Left
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <StatusLabel student={student} />
                  </td>
                  <td className="px-6 py-4 text-right font-bold text-red-500">{student.dueNow > 0 ? `₹ ${student.dueNow.toLocaleString()}` : '-'}</td>
                  <td className="px-6 py-4 text-right font-bold text-brand-secondary">{student.aheadBy > 0 ? `₹ ${student.aheadBy.toLocaleString()}` : '-'}</td>
                  {canSeeTotals && <td className="px-6 py-4 text-right text-brand-text-dim">{student.discount > 0 ? `₹ ${student.discount.toLocaleString()}` : '-'}</td>}
                  {canSeeTotals && <td className="px-6 py-4 text-right">₹ {student.annualRemaining.toLocaleString()}</td>}
                  <td className="px-6 py-4 text-right">
                    <button 
                      onClick={(e) => { e.stopPropagation(); navigate(student.id); }}
                      className="inline-flex items-center gap-1 text-brand-primary hover:text-brand-primary-hover font-medium transition-colors"
                    >
                      Open Ledger <ChevronRight size={16} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per student; tap it to open their ledger. */}
      <div className="md:hidden divide-y divide-brand-card-border">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-brand-text-dim text-sm">No students found.</div>
        ) : filtered.map(student => (
          <button
            key={student.id}
            type="button"
            onClick={() => navigate(student.id)}
            className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-brand-text text-sm">{student.name}</span>
                {student.discontinued && (
                  <span title="Discontinued" className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full">
                    <CircleSlash2 size={11} /> Left
                  </span>
                )}
              </div>
              <div className="text-sm mt-1"><StatusLabel student={student} /></div>
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1 text-xs text-brand-text-dim">
                {student.aheadBy > 0 && <span>Ahead <b className="text-brand-secondary">₹ {student.aheadBy.toLocaleString()}</b></span>}
                {canSeeTotals && student.discount > 0 && <span>Concession ₹ {student.discount.toLocaleString()}</span>}
                {canSeeTotals && <span>Year left ₹ {student.annualRemaining.toLocaleString()}</span>}
              </div>
            </div>
            <div className="text-right shrink-0">
              {student.dueNow > 0 && <div className="font-bold text-red-500 text-sm">₹ {student.dueNow.toLocaleString()}</div>}
              {student.dueNow > 0 && <div className="text-[10px] uppercase tracking-wide text-brand-text-dim">due now</div>}
            </div>
            <ChevronRight size={18} className="text-brand-text-dim shrink-0" />
          </button>
        ))}
      </div>
    </div>
      } />
      <Route path=":studentId" element={<StudentLedgerViewWrapper wing={wing} />} />
    </Routes>
  );
}
