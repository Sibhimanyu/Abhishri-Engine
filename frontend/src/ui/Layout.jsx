import { Inbox } from 'lucide-react';

/**
 * A titled card. `actions` sit at the right of the title bar. With no title or actions it is a
 * plain card. `padded` puts the standard padding around the body (tables and lists that run to
 * the edge leave it off).
 */
export function SectionCard({ title, subtitle, actions, children, padded = false, className = '' }) {
  return (
    <div className={`bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden ${className}`}>
      {(title || actions) && (
        <div className="px-4 md:px-6 py-4 border-b border-brand-card-border flex flex-wrap items-center justify-between gap-3 bg-black/[0.02] dark:bg-white/[0.02]">
          <div className="min-w-0">
            {title && <h3 className="font-bold text-brand-text">{title}</h3>}
            {subtitle && <p className="text-xs text-brand-text-dim mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {padded ? <div className="p-4 md:p-6">{children}</div> : children}
    </div>
  );
}

/**
 * "Nothing here" in a list or section. `action` (a button) goes under the hint.
 * `compact` for small spaces (inside a card row, a side panel).
 */
export function EmptyState({ title = 'Nothing to report', hint, icon: Icon = Inbox, action, compact = false, className = '' }) {
  return (
    <div className={`${compact ? 'py-8' : 'py-16'} flex flex-col items-center justify-center text-center px-6 ${className}`}>
      {Icon && (
        <div className={`${compact ? 'w-10 h-10 mb-2' : 'w-12 h-12 mb-3'} rounded-full bg-black/5 dark:bg-white/5 flex items-center justify-center`}>
          <Icon size={compact ? 18 : 22} className="text-brand-text-dim" aria-hidden="true" />
        </div>
      )}
      <p className="font-bold text-brand-text">{title}</p>
      {hint && <p className="text-sm text-brand-text-dim mt-1 max-w-sm">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A page's title row: icon, title, a line under it, and actions on the right (below on phones). */
export function PageHeader({ title, subtitle, icon: Icon, actions, as: Heading = 'h1', className = '' }) {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <Heading className="text-xl font-bold text-brand-text tracking-tight flex items-center gap-2">
          {Icon && <Icon size={20} className="text-brand-primary shrink-0" aria-hidden="true" />}
          <span className="min-w-0">{title}</span>
        </Heading>
        {subtitle && <p className="text-sm text-brand-text-dim mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
