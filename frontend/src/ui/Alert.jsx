import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

// Tones: error | warning | info | success. The Pill colour names (red | amber | blue | green)
// work too, so a status shown as a Pill and as an Alert can share one tone value.
const TONES = {
  error: { icon: AlertCircle, cls: 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300', iconCls: 'text-red-500' },
  warning: { icon: AlertTriangle, cls: 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200', iconCls: 'text-amber-500' },
  info: { icon: Info, cls: 'bg-blue-500/10 border-blue-500/25 text-blue-800 dark:text-blue-200', iconCls: 'text-blue-500' },
  success: { icon: CheckCircle2, cls: 'bg-green-500/10 border-green-500/25 text-green-800 dark:text-green-200', iconCls: 'text-green-500' },
};
const ALIASES = { red: 'error', amber: 'warning', blue: 'info', green: 'success', primary: 'info', neutral: 'info' };

/**
 * A message in the page: an error that stopped something, a warning, a note, a success.
 * <Alert tone="error" title="Couldn't save">The network dropped. Try again.</Alert>
 * `action` sits at the end (a retry button); `onDismiss` adds an X.
 */
export default function Alert({ tone = 'error', title, children, icon, action, onDismiss, className = '' }) {
  const t = TONES[tone] || TONES[ALIASES[tone]] || TONES.error;
  const Icon = icon === undefined ? t.icon : icon;
  const loud = (TONES[tone] ? tone : ALIASES[tone]) === 'error';
  return (
    <div role={loud ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${t.cls} ${className}`}>
      {Icon && <Icon size={18} aria-hidden="true" className={`shrink-0 mt-px ${t.iconCls}`} />}
      <div className="flex-1 min-w-0 break-words">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 opacity-90' : 'font-medium'}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="shrink-0 -my-1.5 -mr-2 w-8 h-8 flex items-center justify-center rounded-md opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
