import { useState, useEffect, useMemo } from 'react';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { firestore } from '../firebase';
import { CheckCircle, AlertCircle } from 'lucide-react';
import Segmented from '../ui/Segmented';

// Settings > Notification log: every Arattai and WhatsApp message the system sent and what
// happened to each (written to notification_log by functions/src/notify/sendLog.js; staff
// notifications by notify/dispatch.js). Entries from before `channel` and `source` existed are
// Arattai staff notifications.

const PAGE = 25;
const STATUS = {
  sent: 'bg-green-500/10 text-green-600 dark:text-green-400',
  partial: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  skipped: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400',
  off: 'bg-black/5 dark:bg-white/5 text-brand-text-dim',
};
const CHANNELS = { arattai: 'Arattai', whatsapp: 'WhatsApp' };
const SOURCES = { 'staff notification': 'Staff notification', 'sign-in code': 'Sign-in code', 'inbox reply': 'Inbox reply', broadcast: 'Broadcast', whatsapp: 'Message' };
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'staff', label: 'Staff notifications' },
  { value: 'code', label: 'Sign-in codes' },
  { value: 'inbox', label: 'Inbox & broadcasts' },
  { value: 'whatsapp', label: 'WhatsApp' },
];

const channelOf = n => n.channel || 'arattai';
const sourceOf = n => n.source || 'staff notification';
const MATCH = {
  all: () => true,
  staff: n => sourceOf(n) === 'staff notification',
  code: n => sourceOf(n) === 'sign-in code',
  inbox: n => ['inbox reply', 'broadcast'].includes(sourceOf(n)),
  whatsapp: n => channelOf(n) === 'whatsapp',
};

function Badge({ children }) {
  return <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[10px] font-bold uppercase tracking-wide text-brand-text-dim">{children}</span>;
}

function Chip({ result }) {
  const status = result?.status || 'off';
  const detail = [
    result?.reason,
    result?.error,
    ...(result?.failed || []).map(f => `${f.to}: ${f.error}`),
    result?.skipped?.length ? `No phone: ${result.skipped.join(', ')}` : '',
  ].filter(Boolean).join('\n');
  return (
    <span title={detail || undefined} className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${STATUS[status] || STATUS.off}`}>
      {status === 'off' ? 'not sent (off)' : status}{result?.mode === 'sandbox' ? ' (sandbox)' : ''}
    </span>
  );
}

export default function AdminNotificationLog() {
  const [log, setLog] = useState([]);
  const [count, setCount] = useState(PAGE);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    const q = query(collection(firestore, 'notification_log'), orderBy('at', 'desc'), limit(count));
    return onSnapshot(q, snap => setLog(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      err => console.warn('Failed to load notification log', err));
  }, [count]);

  // Entries before `source` existed can't be found by a query on it, so the filter is applied
  // here, on the pages loaded so far.
  const shown = useMemo(() => log.filter(MATCH[filter]), [log, filter]);
  const more = log.length >= count;
  // A filter that shows little keeps reading further back, up to a point.
  useEffect(() => {
    if (filter !== 'all' && more && shown.length < 15 && count < 300) setCount(c => c + 50);
  }, [filter, more, shown.length, count]);

  return (
    <div className="space-y-4">
      <Segmented options={FILTERS} value={filter} onChange={setFilter} ariaLabel="Kind of message" />
      {shown.length === 0 ? (
        <p className="text-xs text-brand-text-dim">{log.length === 0 ? 'None yet. Messages appear here once one is sent.' : 'Nothing of this kind in the recent log.'}</p>
      ) : (
        <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
          {shown.map(n => {
            const channel = channelOf(n);
            const result = n.results?.[channel];
            const anyBad = ['failed', 'partial', 'skipped', 'off'].includes(result?.status);
            const to = n.name ? `${n.name} (${n.audience})` : n.audience;
            return (
              <li key={n.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                {anyBad ? <AlertCircle size={16} className="text-amber-500 shrink-0" /> : <CheckCircle size={16} className="text-green-500 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-brand-text truncate" title={n.text || n.title}>{n.title || n.kind}</p>
                  <p className="text-[11px] text-brand-text-dim truncate">
                    {n.at?.toDate ? n.at.toDate().toLocaleString() : ''} · to {to}{result?.reason ? ` · ${result.reason}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Badge>{CHANNELS[channel] || channel}</Badge>
                  <Badge>{SOURCES[sourceOf(n)] || sourceOf(n)}</Badge>
                  <Chip result={result} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {more && (
        <button type="button" onClick={() => setCount(c => c + PAGE)} className="px-3 py-1.5 min-h-9 rounded-full text-sm font-medium text-brand-primary bg-brand-primary/10 hover:bg-brand-primary/15">
          Load more
        </button>
      )}
    </div>
  );
}
