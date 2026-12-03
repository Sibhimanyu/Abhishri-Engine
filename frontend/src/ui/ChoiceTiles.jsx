import { Check } from 'lucide-react';

/**
 * One choice control: tiles with a title and an optional line under it.
 * `multiple`: any number can be on (checkbox semantics); otherwise exactly one (radio semantics).
 * options: [{ value, title, description?, disabled?, reason? }]. `value` is an array when multiple.
 * A disabled tile is dimmed; its `reason` shows as a tooltip. `readOnly` shows the picture without
 * letting anyone change it (view screens).
 */
export default function ChoiceTiles({ options, value, onChange, multiple = false, readOnly = false, label, className = '' }) {
  const selected = (v) => (multiple ? (value || []).includes(v) : value === v);
  const toggle = (v) => {
    if (multiple) onChange?.(selected(v) ? (value || []).filter((x) => x !== v) : [...(value || []), v]);
    else onChange?.(v);
  };
  return (
    <div role={multiple ? 'group' : 'radiogroup'} aria-label={label} className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${className}`}>
      {options.map((o) => {
        const on = selected(o.value);
        const locked = readOnly || o.disabled;
        return (
          <button
            key={o.value}
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            aria-disabled={locked || undefined}
            title={o.disabled ? o.reason : undefined}
            tabIndex={readOnly ? -1 : undefined}
            onClick={() => { if (!locked) toggle(o.value); }}
            className={`relative text-left rounded-lg border px-3 py-2.5 pr-9 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 ${on ? 'border-brand-primary bg-brand-primary/10' : 'border-brand-card-border bg-brand-bg'} ${locked ? 'cursor-default' : 'cursor-pointer hover:border-brand-primary/60'} ${o.disabled ? 'opacity-55' : ''}`}
          >
            <span className={`block text-sm font-bold ${on ? 'text-brand-primary' : 'text-brand-text'}`}>{o.title}</span>
            {o.description && <span className="block text-xs text-brand-text-dim leading-snug mt-0.5">{o.description}</span>}
            {on && (
              <span aria-hidden="true" className="absolute top-2 right-2 w-5 h-5 rounded-full bg-brand-primary text-white flex items-center justify-center">
                <Check size={12} strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
