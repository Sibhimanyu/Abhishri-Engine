import { useState, useEffect, useMemo } from 'react';
import { ref, get } from 'firebase/database';
import { X } from 'lucide-react';
import { rtdb } from '../firebase';
import { Spinner } from './Spinner';
import { localKey, parseISODate, startOfMonth, endOfMonth, addDays } from '../utils/reportUtils';
import { summarize } from '../utils/attendanceHistory';

const RANGES = [
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 90 days' },
  { id: 'month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
];

// Every calendar day of a range as 'YYYY-MM-DD', oldest first. Today is the latest possible end.
function rangeKeys(id) {
  const today = new Date();
  let start, end = today;
  if (id === '30' || id === '90') {
    start = addDays(today, -(Number(id) - 1));
  } else if (id === 'month') {
    start = startOfMonth(today);
  } else {
    const prev = addDays(startOfMonth(today), -1);
    start = startOfMonth(prev);
    end = endOfMonth(prev);
  }
  const keys = [];
  for (let d = start; d <= end && d <= today; d = addDays(d, 1)) keys.push(localKey(d));
  return keys;
}

const STATUS_STYLE = {
  present: 'bg-green-500',
  absent: 'bg-red-500',
  late: 'bg-yellow-500',
};
const BADGE_STYLE = {
  absent: 'bg-red-500/15 text-red-600 dark:text-red-400',
  late: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400',
};

const fmtDate = (dk) => parseISODate(dk).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// One person's attendance: counts, a day-by-day strip, and every absent / late day with its reason.
export default function AttendanceHistory({ entity, modulePath, staff, initialRange = '30', onClose }) {
  const [rangeId, setRangeId] = useState(initialRange);
  const [loaded, setLoaded] = useState({ key: '', days: {} });
  const keys = useMemo(() => rangeKeys(rangeId), [rangeId]);
  const loadKey = `${modulePath}|${rangeId}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all(keys.map(dk => get(ref(rtdb, `modules/${modulePath}/attendance/${dk}`))))
      .then(snaps => {
        const days = {};
        snaps.forEach((snap, i) => { if (snap.exists()) days[keys[i]] = snap.val() || {}; });
        if (!cancelled) setLoaded({ key: loadKey, days });
      })
      .catch(err => {
        console.error('Failed to load attendance history:', err);
        if (!cancelled) setLoaded({ key: loadKey, days: {}, failed: true });
      });
    return () => { cancelled = true; };
  }, [keys, modulePath, loadKey]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ready = loaded.key === loadKey;
  const summary = useMemo(() => (ready ? summarize(loaded.days, entity, { staff }) : null), [ready, loaded, entity, staff]);
  const name = entity.name || entity.email;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label={`Attendance history for ${name}`} className="bg-brand-card border border-brand-card-border rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-brand-card-border flex items-center justify-between bg-black/5 dark:bg-white/5">
          <h2 className="text-lg font-bold text-brand-text truncate">{name}</h2>
          <button onClick={onClose} aria-label="Close" className="text-brand-text-dim hover:text-brand-text p-2 hover:bg-black/5 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <select
            value={rangeId}
            onChange={(e) => setRangeId(e.target.value)}
            aria-label="Date range"
            className="bg-brand-bg border border-brand-card-border rounded-md py-2 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary w-full text-brand-text font-medium"
          >
            {RANGES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>

          {!ready ? (
            <div className="py-10 flex justify-center"><Spinner /></div>
          ) : loaded.failed ? (
            <p className="py-6 text-center text-sm text-brand-text-dim">Could not load attendance. Check your connection and try again.</p>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-brand-bg border border-brand-card-border rounded-lg p-2"><div className="text-xl font-black text-brand-text">{summary.total}</div><div className="text-[10px] font-bold uppercase text-brand-text-dim">Marked</div></div>
                <div className="bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-900/30 rounded-lg p-2"><div className="text-xl font-black text-green-700 dark:text-green-400">{summary.present}</div><div className="text-[10px] font-bold uppercase text-green-600">Present</div></div>
                <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/30 rounded-lg p-2"><div className="text-xl font-black text-red-700 dark:text-red-400">{summary.absent}</div><div className="text-[10px] font-bold uppercase text-red-600">Absent</div></div>
                <div className="bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-900/30 rounded-lg p-2"><div className="text-xl font-black text-yellow-700 dark:text-yellow-400">{summary.late}</div><div className="text-[10px] font-bold uppercase text-yellow-600">Late</div></div>
              </div>

              <div>
                <div className="flex flex-wrap gap-1" aria-label="Day by day">
                  {keys.map(dk => {
                    const status = loaded.days[dk]?.[entity.id]?.status;
                    const counted = status && summarize({ [dk]: loaded.days[dk] }, entity, { staff }).total > 0;
                    return (
                      <span
                        key={dk}
                        title={`${fmtDate(dk)}: ${counted ? status : 'not marked'}`}
                        className={`w-3 h-3 rounded-sm ${counted && STATUS_STYLE[status] ? STATUS_STYLE[status] : 'bg-black/10 dark:bg-white/10'}`}
                      />
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-brand-text-dim">Oldest to newest. Grey days were not marked.</p>
              </div>

              <div>
                <h3 className="text-sm font-bold text-brand-text mb-2">Absent and late days</h3>
                {summary.marked.length === 0 ? (
                  <p className="text-sm text-brand-text-dim">No absent or late days in this range.</p>
                ) : (
                  <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
                    {summary.marked.map(m => (
                      <li key={m.date} className="p-3 flex items-start gap-3">
                        <span className={`shrink-0 text-[10px] uppercase tracking-wide font-bold px-2 py-0.5 rounded-full ${BADGE_STYLE[m.status]}`}>{m.status}</span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-brand-text">{fmtDate(m.date)}</div>
                          <div className={`text-xs break-words ${m.note ? 'text-brand-text-dim' : 'italic text-brand-text-dim'}`}>{m.note || 'No reason given'}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
