import { useState, useEffect } from 'react';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { firestore } from '../firebase';
import { Send, CheckCircle, AlertCircle } from 'lucide-react';

// Settings > Notification log: the last staff notifications and what happened to each
// (written by functions/src/notify/dispatch.js to notification_log).

const STATUS = {
  sent: 'bg-green-500/10 text-green-600 dark:text-green-400',
  partial: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  skipped: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400',
  off: 'bg-black/5 dark:bg-white/5 text-brand-text-dim',
};

function Chip({ name, result }) {
  const status = result?.status || 'off';
  const detail = [
    result?.reason,
    result?.error,
    ...(result?.failed || []).map(f => `${f.to}: ${f.error}`),
    result?.skipped?.length ? `No phone: ${result.skipped.join(', ')}` : '',
  ].filter(Boolean).join('\n');
  return (
    <span title={detail || undefined} className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${STATUS[status] || STATUS.off}`}>
      {name}: {status === 'off' ? 'not sent (off)' : status}{result?.mode === 'sandbox' ? ' (sandbox)' : ''}
    </span>
  );
}

export default function AdminNotificationLog() {
  const [log, setLog] = useState([]);

  useEffect(() => {
    const q = query(collection(firestore, 'notification_log'), orderBy('at', 'desc'), limit(15));
    return onSnapshot(q, snap => setLog(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      err => console.warn('Failed to load notification log', err));
  }, []);

  return (
    <div className="bg-brand-card border border-brand-card-border rounded-xl shadow-sm p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-2">
        <Send size={18} className="text-brand-primary" />
        <h3 className="font-semibold text-brand-text text-lg">Notification log</h3>
      </div>
      {log.length === 0 ? (
        <p className="text-xs text-brand-text-dim">None yet. Notifications appear here once one is sent.</p>
      ) : (
        <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
          {log.map(n => {
            const anyBad = ['failed', 'partial', 'skipped', 'off'].includes(n.results?.arattai?.status);
            return (
              <li key={n.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                {anyBad ? <AlertCircle size={16} className="text-amber-500 shrink-0" /> : <CheckCircle size={16} className="text-green-500 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-brand-text truncate" title={n.text}>{n.title || n.kind}</p>
                  <p className="text-[11px] text-brand-text-dim truncate">
                    {n.at?.toDate ? n.at.toDate().toLocaleString() : ''} · to {n.audience}{n.results?.arattai?.reason ? ` · ${n.results.arattai.reason}` : ''}
                  </p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <Chip name="Arattai" result={n.results?.arattai} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
