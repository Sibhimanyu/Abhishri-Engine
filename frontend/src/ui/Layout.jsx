import { ArrowLeft, Inbox } from 'lucide-react';
import Button from './Button';

/**
 * A titled card. `actions` sit at the right of the title bar. With no title or actions it is a
 * plain card. `padded` puts the standard padding around the body (tables and lists that run to
 * the edge leave it off).
 */
export function SectionCard({ title, subtitle, icon: Icon, actions, children, padded = false, className = '' }) {
  return (
    <div className={`bg-brand-card border border-brand-card-border rounded-xl shadow-sm overflow-hidden ${className}`}>
      {(title || actions) && (
        <div className="px-4 md:px-6 py-4 border-b border-brand-card-border flex flex-wrap items-center justify-between gap-3 bg-black/[0.02] dark:bg-white/[0.02]">
          <div className="min-w-0">
            {title && (
              <h3 className="font-bold text-brand-text flex items-center gap-2">
                {Icon && <Icon size={18} className="text-brand-text-dim shrink-0" aria-hidden="true" />}
                {title}
              </h3>
            )}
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

/**
 * The one page for a person's record: staff and student, new / view / edit. Same width (the full
 * page), same top bar, same identity card, same grid of section cards.
 *   top bar: back button at the left; at the right the page `title` (new person) and/or `actions`
 *            (Save, Cancel, Edit...).
 *   identity: the content of the card at the top (name, sign-in, contact...); the avatar is
 *            drawn from `avatarLetter`.
 *   children: the section cards (use <ProfileGrid>).
 * Pass `as="form"` with `onSubmit` / `id` to make the whole page one form (the submit button in
 * the top bar then uses form={id}).
 */
export function ProfileShell({ backLabel = 'Back to Directory', onBack, backDisabled, title, titleIcon: TitleIcon, actions, avatarLetter = '?', identity, as: Root = 'div', children, ...rest }) {
  return (
    <Root className="animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-6" {...rest}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" icon={ArrowLeft} onClick={onBack} disabled={backDisabled} className="bg-black/5 dark:bg-white/5 whitespace-nowrap">
          <span className="sm:hidden">Back</span><span className="hidden sm:inline">{backLabel}</span>
        </Button>
        {(title || actions) && (
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            {title && (
              <h2 className="text-lg font-extrabold text-brand-text flex items-center gap-2">
                {TitleIcon && <TitleIcon className="text-brand-primary" size={22} aria-hidden="true" />}
                {title}
              </h2>
            )}
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
      </div>
      {identity && (
        <div className="bg-brand-card border border-brand-card-border rounded-xl p-4 md:p-6 shadow-sm flex flex-col md:flex-row gap-6 items-start">
          <div aria-hidden="true" className="w-20 h-20 rounded-2xl text-white flex items-center justify-center font-bold text-3xl shadow-inner shrink-0 bg-gradient-to-tr from-brand-secondary/80 to-brand-primary/80 uppercase border border-brand-card-border">
            {(avatarLetter || '?').charAt(0)}
          </div>
          <div className="flex-1 w-full min-w-0">{identity}</div>
        </div>
      )}
      {children}
    </Root>
  );
}

/** The section cards of a ProfileShell: one column on phones, two from md up. Give a card `className="md:col-span-2"` to span. */
export function ProfileGrid({ children, className = '' }) {
  return <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${className}`}>{children}</div>;
}

/**
 * A settings-style form: sections stacked in one card, each a row. From md up the left third holds
 * the title, icon and a line of description; the right two-thirds hold the fields. Phones stack.
 */
export function FormSections({ children, className = '' }) {
  return <div className={`bg-brand-card border border-brand-card-border rounded-xl shadow-sm divide-y divide-brand-card-border ${className}`}>{children}</div>;
}

export function FormSection({ title, description, icon: Icon, children }) {
  return (
    <section className="p-4 md:p-6 grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8">
      <div className="min-w-0">
        <h3 className="font-bold text-brand-text flex items-center gap-2">
          {Icon && <Icon size={18} className="text-brand-text-dim shrink-0" aria-hidden="true" />}
          {title}
        </h3>
        {description && <p className="text-xs text-brand-text-dim mt-1 leading-snug">{description}</p>}
      </div>
      <div className="md:col-span-2 min-w-0">{children}</div>
    </section>
  );
}
