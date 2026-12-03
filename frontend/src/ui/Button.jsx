import { buttonClass } from './styles';

/**
 * The app's button.
 *   variant: primary | secondary (default) | ghost | danger
 *   size:    md (default) | sm | icon (a 40px square; needs an aria-label, since it has no words)
 *   icon:    a lucide icon component drawn before the label
 *   loading: shows a spinner in place of the icon and blocks clicks
 * Anything else (onClick, type, disabled, title, form…) goes to the <button>. type defaults to
 * "button" so a button inside a form doesn't submit it by accident.
 */
export default function Button({ variant = 'secondary', size = 'md', icon: Icon, loading = false, disabled, type = 'button', className = '', children, ref, ...rest }) {
  if (import.meta.env.DEV && size === 'icon' && !rest['aria-label'] && !rest['aria-labelledby']) {
    console.error('Button size="icon" needs an aria-label so screen readers can name it.');
  }
  const iconSize = size === 'sm' ? 14 : size === 'icon' ? 18 : 16;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, className })}
      {...rest}
    >
      {loading
        ? <span aria-hidden="true" className="animate-spin rounded-full border-2 border-current border-r-transparent shrink-0" style={{ width: iconSize - 2, height: iconSize - 2 }} />
        : Icon && <Icon size={iconSize} aria-hidden="true" className="shrink-0" />}
      {children}
    </button>
  );
}
