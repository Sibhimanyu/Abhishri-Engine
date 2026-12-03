import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

/**
 * A row of pills; one is chosen. The look of the Settings page pills.
 *   options: [{ value, label, icon?, badge?, badgeTitle?, to? }]
 *   value / onChange(value): which one is chosen. An option with `to` is a link instead
 *   (it is chosen when value === option.value; navigation does the change).
 *   ariaLabel: what the row picks ("Settings pages", "Who to mark").
 *   fill: on phones the pills share the full width.
 * The row scrolls sideways when it doesn't fit, keeping the chosen pill in view.
 */
export default function Segmented({ options, value, onChange, ariaLabel, fill = false, className = '' }) {
  const row = useRef(null);
  useEffect(() => {
    row.current?.querySelector('[data-chosen]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  return (
    <div ref={row} role="group" aria-label={ariaLabel} className={`flex scroll-tabs edge-fade gap-1.5 -mx-1 px-1 ${className}`}>
      {options.map(o => {
        const chosen = o.value === value;
        const Icon = o.icon;
        const cls = `flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-9 rounded-full text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 ${fill ? 'flex-1 sm:flex-none' : ''} ${
          chosen
            ? 'bg-brand-primary/10 text-brand-primary'
            : 'text-brand-text-dim hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
        }`;
        const inner = (
          <>
            {Icon && <Icon size={14} className="shrink-0" aria-hidden="true" />}
            {o.label}
            {o.badge > 0 && (
              <span className="min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-black flex items-center justify-center" title={o.badgeTitle}>{o.badge}</span>
            )}
          </>
        );
        return o.to ? (
          <Link key={o.value} to={o.to} aria-current={chosen ? 'page' : undefined} data-chosen={chosen || undefined} className={cls}>{inner}</Link>
        ) : (
          <button key={o.value} type="button" aria-pressed={chosen} data-chosen={chosen || undefined} onClick={() => onChange?.(o.value)} className={cls}>{inner}</button>
        );
      })}
    </div>
  );
}
