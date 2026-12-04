import { useState, useEffect, useMemo } from 'react';
import { collection, query, where, orderBy, limit, startAfter, getDocs } from 'firebase/firestore';
import { firestore } from '../firebase';
import { CheckCircle, AlertCircle, ScrollText, ChevronDown, User, Clock } from 'lucide-react';
import Segmented from '../ui/Segmented';
import Alert from '../ui/Alert';
import { Select, TextInput } from '../ui/Field';
import { CenteredSpinner } from './Spinner';
import {
  PAGE, MESSAGE_AREAS, emptySources, addPage, failSource, fromAudit, fromNotification, nextFetch, visibleRows,
  hasMore, readable, peopleSeen, modulesSeen, rangeBounds,
} from '../utils/activityFeed';

// Settings > Activity log: what was changed (audit_logs) and what was sent (notification_log,
// every Arattai and WhatsApp message) in one list, newest first. The merge and paging are in
// utils/activityFeed.js. The date range is asked of Firestore; the other filters are applied to
// the rows read so far, reading further back (up to a cap) while a filter finds little.

const SOURCE = {
  audit: { collection: 'audit_logs', field: 'timestamp', make: fromAudit },
  notify: { collection: 'notification_log', field: 'at', make: fromNotification },
};
const STATUS = {
  sent: 'bg-green-500/10 text-green-600 dark:text-green-400',
  partial: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  skipped: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400',
  off: 'bg-black/5 dark:bg-white/5 text-brand-text-dim',
};
const KINDS = [{ value: 'all', label: 'All' }, { value: 'changes', label: 'Changes' }, { value: 'messages', label: 'Messages' }];
const RANGES = [{ value: 'all', label: 'Any time' }, { value: 'today', label: 'Today' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: 'custom', label: 'Custom dates' }];

async function readPage(source, state, bounds) {
  const { collection: name, field, make } = SOURCE[source];
  const cursor = state[source].cursor;
  const q = query(collection(firestore, name),
    ...(bounds.from ? [where(field, '>=', new Date(bounds.from))] : []),
    ...(bounds.to ? [where(field, '<=', new Date(bounds.to))] : []),
    orderBy(field, 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE));
  const snap = await getDocs(q);
  return { rows: snap.docs.map(d => make(d.id, d.data())), cursor: snap.docs[snap.docs.length - 1] };
}

function Badge({ children }) {
  return <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[10px] font-bold uppercase tracking-wide text-brand-text-dim">{children}</span>;
}

function ActivityRow({ r }) {
  const [open, setOpen] = useState(false);
  const bad = r.kind === 'message' && ['failed', 'partial', 'skipped', 'off'].includes(r.status);
  const Icon = r.kind === 'change' ? ScrollText : bad ? AlertCircle : CheckCircle;
  const tone = r.kind === 'change' ? 'text-brand-primary' : bad ? 'text-amber-500' : 'text-green-500';
  const expandable = r.fields.length > 0 || r.json;
  return (
    <li className="p-3">
      <div className="flex items-start sm:items-center gap-3 sm:gap-4 flex-wrap sm:flex-nowrap">
        <Icon size={16} className={`${tone} shrink-0 mt-0.5 sm:mt-0`} aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-brand-text font-medium truncate" title={r.title}>{r.title}</p>
          <p className="text-[11px] text-brand-text-dim flex flex-wrap gap-x-3 gap-y-0.5 min-w-0">
            <span className="inline-flex items-center gap-1"><Clock size={11} aria-hidden="true" />{r.at ? new Date(r.at).toLocaleString() : '-'}</span>
            <span className="inline-flex items-center gap-1 min-w-0 break-all"><User size={11} aria-hidden="true" className="shrink-0" />{r.who}</span>
            {r.target && <span className="min-w-0 break-words">{r.kind === 'message' ? 'to ' : ''}{r.target}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 basis-full pl-7 sm:basis-auto sm:pl-0 sm:justify-end sm:max-w-[45%]">
          {r.badges.map((b, i) => <Badge key={`${b}${i}`}>{b}</Badge>)}
          {r.kind === 'message' && (
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${STATUS[r.status] || STATUS.off}`}>
              {r.status === 'off' ? 'not sent (off)' : r.status}{r.mode === 'sandbox' ? ' (sandbox)' : ''}
            </span>
          )}
          {expandable && (
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={open ? 'Hide details' : 'Show details'}
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-full text-brand-text-dim hover:bg-black/5 dark:hover:bg-white/5">
              <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      </div>
      {open && (
        <div className="mt-2 sm:ml-8 space-y-1.5 text-xs">
          {r.fields.map(([k, v]) => (
            <div key={k} className="flex gap-3"><span className="w-24 shrink-0 text-brand-text-dim">{k}</span><span className="text-brand-text break-words whitespace-pre-wrap min-w-0">{v}</span></div>
          ))}
          {r.json && (
            <pre className="bg-black/5 dark:bg-white/5 border border-brand-card-border rounded-lg p-3 text-xs text-brand-text overflow-x-auto whitespace-pre-wrap">{JSON.stringify(r.json, null, 2)}</pre>
          )}
        </div>
      )}
    </li>
  );
}

export default function AdminActivityLog() {
  const [kind, setKind] = useState('all');
  const [area, setArea] = useState('all');
  const [person, setPerson] = useState('');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [want, setWant] = useState(PAGE);
  const [feed, setFeed] = useState({ key: null, state: emptySources() });
  const [errors, setErrors] = useState({});

  const bounds = useMemo(() => rangeBounds(range, customFrom, customTo), [range, customFrom, customTo]);
  const boundsKey = `${bounds.from || ''}-${bounds.to || ''}`;
  const filters = useMemo(() => ({ kind, area, person, search, ...bounds }), [kind, area, person, search, bounds]);
  const active = area !== 'all' || person.trim() !== '' || search.trim() !== '';

  useEffect(() => {
    if (feed.key !== boundsKey) { setFeed({ key: boundsKey, state: emptySources() }); setErrors({}); setWant(PAGE); return undefined; }
    const source = nextFetch(feed.state, filters, { want, loadMore: want > PAGE });
    if (!source) return undefined;
    let cancelled = false;
    readPage(source, feed.state, bounds).then(
      ({ rows, cursor }) => { if (!cancelled) setFeed(f => ({ ...f, state: addPage(f.state, source, rows, cursor) })); },
      (err) => {
        console.warn(`Failed to load ${SOURCE[source].collection}`, err);
        if (!cancelled) { setErrors(e => ({ ...e, [source]: true })); setFeed(f => ({ ...f, state: failSource(f.state, source) })); }
      });
    return () => { cancelled = true; };
  }, [feed, filters, want, boundsKey, bounds]);

  const rows = useMemo(() => visibleRows(feed.state, filters), [feed.state, filters]);
  const shown = rows.slice(0, want);
  const more = rows.length > want || hasMore(feed.state, filters);
  const loaded = feed.state.audit.items.length + feed.state.notify.items.length;
  const reading = nextFetch(feed.state, filters, { want, loadMore: want > PAGE }) !== null;

  const modules = modulesSeen(feed.state);
  const areaOptions = [{ value: 'all', label: 'All areas' },
    ...(kind !== 'messages' ? modules.map(m => ({ value: `mod:${m}`, label: kind === 'all' ? `Changes: ${readable(m)}` : readable(m) })) : []),
    ...(kind !== 'changes' ? MESSAGE_AREAS.map(a => ({ ...a, label: kind === 'all' ? a.label : a.label.replace('Messages: ', '') })) : [])];
  const pickKind = (k) => { setKind(k); setArea('all'); setWant(PAGE); };
  const people = peopleSeen(feed.state);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <Segmented options={KINDS} value={kind} onChange={pickKind} ariaLabel="Kind of activity" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <Select value={area} onChange={setArea} options={areaOptions} aria-label="Area" />
          <TextInput value={person} onChange={setPerson} placeholder="Who (type or pick)" aria-label="Person" list="activity-people" />
          <Select value={range} onChange={setRange} options={RANGES} aria-label="Date range" />
          <TextInput value={search} onChange={setSearch} placeholder="Search title, target, details" aria-label="Search activity" type="search" />
        </div>
        <datalist id="activity-people">{people.map(p => <option key={p} value={p} />)}</datalist>
        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-brand-text-dim">
            <TextInput type="date" value={customFrom} onChange={setCustomFrom} aria-label="From date" className="w-auto" />
            <span>to</span>
            <TextInput type="date" value={customTo} onChange={setCustomTo} aria-label="To date" className="w-auto" />
          </div>
        )}
      </div>

      {(errors.audit || errors.notify) && (
        <Alert tone="error" title="Some activity couldn't be loaded">
          {errors.audit && errors.notify ? 'Changes and messages' : errors.audit ? 'Changes' : 'Messages'} could not be read (permission or network). The rest is shown.
        </Alert>
      )}

      {reading && shown.length === 0 ? <CenteredSpinner /> : shown.length === 0 ? (
        <p className="text-xs text-brand-text-dim">{loaded === 0 ? 'Nothing here yet.' : 'Nothing matches these filters in what has been loaded.'}</p>
      ) : (
        <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
          {shown.map(r => <ActivityRow key={r.id} r={r} />)}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {more && (
          <button type="button" onClick={() => setWant(w => w + PAGE)} className="px-3 py-1.5 min-h-9 rounded-full text-sm font-medium text-brand-primary bg-brand-primary/10 hover:bg-brand-primary/15">
            Load more
          </button>
        )}
        {active && loaded > 0 && (
          <span className="text-xs text-brand-text-dim">
            {more ? `Showing matches from the last ${loaded} loaded. Load more to look further back.` : `Showing matches from all ${loaded} entries in this range.`}
          </span>
        )}
      </div>
    </div>
  );
}
