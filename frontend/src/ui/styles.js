// Class strings shared by the building blocks, for the few places that must style a raw
// element (an <input> whose handler wants the event, a <Link> that looks like a button).

/** The one look for text inputs, selects and text areas. Add `w-full` where it should fill. */
export const controlClass = 'bg-brand-bg border border-brand-card-border rounded-lg px-3 py-2 text-sm text-brand-text placeholder:text-brand-text-dim/70 focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-colors disabled:opacity-60 aria-[invalid=true]:border-red-500/60';

const BUTTON_BASE = 'inline-flex items-center justify-center gap-2 text-center leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:opacity-50 disabled:pointer-events-none';

export const BUTTON_VARIANTS = {
  primary: 'bg-brand-primary hover:bg-brand-primary-hover text-white font-bold',
  secondary: 'bg-brand-bg border border-brand-card-border hover:bg-black/5 dark:hover:bg-white/5 text-brand-text font-medium',
  ghost: 'text-brand-text-dim hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5 font-medium',
  danger: 'text-red-600 dark:text-red-400 border border-red-500/30 hover:bg-red-500/10 font-medium',
};

export const BUTTON_SIZES = {
  md: 'px-4 py-2 rounded-lg text-sm',
  sm: 'px-3 py-1.5 rounded-md text-xs',
  icon: 'w-10 h-10 shrink-0 rounded-lg',
};

/** Button classes, for an element that isn't a <button> (a router Link, a file-picker label). */
export function buttonClass({ variant = 'secondary', size = 'md', className = '' } = {}) {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.secondary} ${BUTTON_SIZES[size] || BUTTON_SIZES.md} ${className}`.trim();
}
