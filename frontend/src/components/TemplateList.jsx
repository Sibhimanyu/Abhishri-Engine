import { useState } from 'react';
import { Plus, RefreshCw, Search, Pencil, Copy, Trash2, Tag } from 'lucide-react';
import { CATEGORIES, LANGUAGES } from '../../../functions/src/shared/templateRules.mjs';
import { EVENTS } from '../../../functions/src/shared/staffMessages.mjs';
import { StatusBadge } from './StaffMessageWording';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { EmptyState } from '../ui/Layout';
import { controlClass } from '../ui/styles';
import { statusInfo, filterTemplates, categoryLabel, STATUS_FILTERS, formatModified } from '../utils/templateUi';

// The list half of Settings > Templates: search, category and status filters, and a row per
// Arattai template with Edit, Duplicate and Delete. AdminTemplates.jsx owns the data.

function Chips({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {[['', 'All'], ...options].map(([v, l]) => (
        <button key={v || 'all'} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${value === v ? 'bg-brand-primary text-white border-brand-primary' : 'bg-brand-bg border-brand-card-border text-brand-text-dim hover:text-brand-text'}`}>{l}</button>
      ))}
    </div>
  );
}

export default function TemplateList({ data, loading, error, flash, busyId, checking, onNew, onRefresh, onRefreshStatuses, onEdit, onDuplicate, onDelete }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const all = data?.templates || [];
  const shown = filterTemplates(all, { q, category, status });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" />
          <input type="search" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or wording" className={`w-full ${controlClass} pl-9`} />
        </div>
        <Button icon={RefreshCw} onClick={onRefresh} loading={loading}>Refresh</Button>
        <Button icon={RefreshCw} onClick={onRefreshStatuses} loading={checking} title="Ask Arattai where each staff template stands">Refresh statuses</Button>
        <Button variant="primary" icon={Plus} onClick={onNew}>New template</Button>
      </div>

      <div className="flex flex-col gap-2">
        <Chips label="Category" value={category} onChange={setCategory} options={Object.entries(CATEGORIES).map(([k, c]) => [k, c.label])} />
        <Chips label="Status" value={status} onChange={setStatus} options={STATUS_FILTERS.map((s) => [s, statusInfo(s).label])} />
      </div>

      {data?.mode === 'sandbox' && <p className="text-[11px] text-brand-text-dim">Sandbox mode: these templates are kept in the app only, and submitting approves them straight away.</p>}
      {flash && <Alert tone={flash.ok ? 'success' : 'error'}>{flash.text}</Alert>}
      {error && <Alert tone="error">Couldn't load templates: {error}</Alert>}

      {!data && loading && <p className="text-sm text-brand-text-dim">Loading…</p>}
      {data && shown.length === 0 && (
        <EmptyState compact title={all.length === 0 ? 'No templates yet. Create the first one with New template.' : 'No templates match.'} />
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-brand-card-border border border-brand-card-border rounded-lg">
          {shown.map((t) => (
            <li key={t.id} className="p-3 flex flex-col md:flex-row md:items-center gap-3">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => onEdit(t)} className="text-sm font-semibold text-brand-text hover:text-brand-primary truncate max-w-full text-left font-mono">{t.name}</button>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand-primary/10 text-brand-primary text-[11px] font-bold"><Tag size={10} /> {categoryLabel(t.type)}</span>
                  <span className="text-[11px] text-brand-text-dim">{LANGUAGES[t.language] || t.language}</span>
                  <StatusBadge status={statusInfo(t.status)} />
                  {t.staffEvent && <span className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/5 text-brand-text-dim text-[11px] font-medium">Staff: {EVENTS[t.staffEvent]?.label || t.staffEvent}{t.staffPending ? ' (new wording, not sending yet)' : ''}</span>}
                </div>
                {t.status === 'rejected' && t.reason && <p className="text-xs text-red-600 dark:text-red-400">Arattai rejected it: {t.reason}</p>}
                <p className="text-xs text-brand-text-dim truncate">{t.title ? `${t.title}. ` : ''}{t.body.replace(/\s*\n\s*/g, ' ')}</p>
                {t.modifiedAt && <p className="text-[11px] text-brand-text-dim">Modified {formatModified(t.modifiedAt)}</p>}
              </div>
              <div className="flex gap-1.5 shrink-0">
                <Button icon={Pencil} onClick={() => onEdit(t)}>Edit</Button>
                <Button icon={Copy} onClick={() => onDuplicate(t)}>Duplicate</Button>
                <Button variant="danger" icon={Trash2} onClick={() => onDelete(t)} disabled={busyId === t.id}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
