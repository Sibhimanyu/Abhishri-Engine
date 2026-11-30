import { Link } from 'react-router-dom';
import { AlertCircle, ChevronRight, Users } from 'lucide-react';
import { StatusBadge } from './StaffMessageWording';

// The "who gets what" table on Settings > Staff notifications. Presentational: the rows come
// from staffNotifyMatrix (utils/staffNotifyMatrix.js).

const COLS = 'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,2fr)_minmax(0,1.3fr)]';

function Audience({ audience, fyi, gated, off }) {
  return (
    <div className="min-w-0 space-y-1">
      {audience.kind === 'group' && (
        <p className="text-sm text-brand-text flex items-center gap-1.5"><Users size={14} className="text-brand-text-dim shrink-0" /> Arattai group <span className="font-mono text-xs text-brand-text-dim truncate">{audience.group}</span></p>
      )}
      {audience.kind === 'admins' && (
        audience.loading ? <p className="text-xs text-brand-text-dim">Loading…</p> : (
          <>
            <p className="text-sm font-medium text-brand-text">All admins{fyi ? ' (FYI)' : ''}</p>
            {audience.people.length === 0
              ? <p className="text-xs text-red-500 font-bold">No admins found</p>
              : (
                <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
                  {audience.people.map(p => (
                    <li key={p.email} className={`text-xs ${p.hasPhone ? 'text-brand-text-dim' : 'text-amber-600 dark:text-amber-400 font-bold'}`}>
                      {p.hasPhone ? p.name : <span title="No Arattai number, so this admin won't get it" className="inline-flex items-center gap-1"><AlertCircle size={12} /> {p.name}: no phone</span>}
                    </li>
                  ))}
                </ul>
              )}
          </>
        )
      )}
      {(audience.kind === 'requester' || audience.kind === 'signer') && <p className="text-sm font-medium text-brand-text">{audience.text}</p>}
      {audience.kind === 'group' && fyi && <p className="text-xs text-brand-text-dim">FYI</p>}
      {!gated && off && <p className="text-[11px] text-brand-text-dim">Sent even when notifications are off.</p>}
    </div>
  );
}

export default function StaffNotifyTable({ matrix, loading, off }) {
  if (loading) return <p className="text-sm text-brand-text-dim">Loading…</p>;
  return (
    <div className="border border-brand-card-border rounded-lg overflow-hidden">
      <div className={`hidden md:grid ${COLS} gap-x-4 px-4 py-2 bg-brand-bg border-b border-brand-card-border text-[11px] font-bold uppercase tracking-wide text-brand-text-dim`}>
        <span>When this happens</span><span>Message</span><span>Who gets it</span><span>Template status</span>
      </div>
      <div className="divide-y divide-brand-card-border">
        {matrix.map(s => (
          <section key={s.id} aria-label={s.label} className="py-1">
            {s.rows.map((r, i) => (
              <div key={r.event} className={`grid grid-cols-1 ${COLS} gap-x-4 gap-y-2 px-4 py-2.5 items-start`}>
                <p className={`text-sm font-semibold text-brand-text ${i > 0 ? 'hidden md:block md:invisible' : ''}`} aria-hidden={i > 0 ? true : undefined}>{s.label}</p>
                <Link to={`/settings/templates/staff/${r.event}`} className="group inline-flex items-center gap-1 text-sm text-brand-primary font-medium hover:underline min-w-0" title="Open the wording and Arattai template">
                  <span className="truncate">{r.label}</span><ChevronRight size={14} className="shrink-0 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                </Link>
                <Audience audience={r.audience} fyi={r.fyi} gated={r.gated} off={off} />
                <div><StatusBadge status={r.status} /></div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
