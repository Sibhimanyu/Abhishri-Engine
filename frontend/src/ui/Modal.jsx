import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import Button from './Button';
import { dialogs } from './dialogs';
import { FOCUSABLE, trapTarget, pushLayer, popLayer, isTopmost, openLayers } from './focusTrap';

const SIZES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

/**
 * The one modal (looks like ui/DialogHost's confirm). A bottom sheet on phones, centred from
 * sm up; never taller than 90% of the screen, and the body scrolls.
 *
 *   <Modal title="Edit plan" onClose={close} footer={<>…buttons…</>} dirty={changed}>…</Modal>
 *
 * Closes with the X, Escape, or a tap outside — except a tap outside does nothing while
 * `dirty` (unsaved typing). Cancel buttons in the footer call onClose themselves.
 * `onSubmit` makes the panel a <form>, so a submit button in the footer submits the body.
 * `title` may be a node; `icon` (lucide) is drawn before it. `subtitle` goes under the title.
 */
export default function Modal({ title, subtitle, icon: Icon, onClose, size = 'md', footer, dirty = false, onSubmit, children, bodyClassName = '', closeLabel = 'Close' }) {
  const panel = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Open: become the top layer, stop the page behind scrolling, move focus in.
  // Close: give focus back to whatever opened the modal.
  useEffect(() => {
    const layer = pushLayer();
    const opener = document.activeElement;
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = 'hidden';
    const el = panel.current;
    // Focus the panel (its title is read out), not the first field: on phones that would pop
    // the keyboard over the sheet. A field with autoFocus has already taken focus.
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e) => {
      // A confirm()/ask() dialog opened from this modal answers its own Escape.
      if (e.key !== 'Escape' || !isTopmost(layer) || dialogs.getState().dialog) return;
      e.stopPropagation();
      onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popLayer(layer);
      if (openLayers() === 0) html.style.overflow = prevOverflow;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const el = panel.current;
    const list = [...el.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null || n === document.activeElement);
    const target = trapTarget(list, document.activeElement, e.shiftKey);
    if (target === null) return;
    e.preventDefault();
    (target === 'panel' ? el : target).focus();
  };

  const Panel = onSubmit ? 'form' : 'div';
  const panelProps = onSubmit ? { onSubmit: (e) => { e.preventDefault(); onSubmit(e); } } : {};

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/50" aria-hidden="true" onClick={() => { if (!dirty) onClose?.(); }} />
      <Panel
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`relative w-full ${SIZES[size] || SIZES.md} max-h-[90dvh] flex flex-col bg-brand-card text-brand-text border border-brand-card-border rounded-t-2xl sm:rounded-2xl shadow-xl focus:outline-none`}
        {...panelProps}
      >
        {/* Grab handle: says "sheet" on phones. */}
        <div aria-hidden="true" className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20 shrink-0" />
        <div className="flex items-start gap-3 pl-5 pr-3 pt-3 sm:pt-4 pb-2 shrink-0">
          <div className="flex-1 min-w-0 pt-1.5">
            {title && (
              <h2 id={titleId} className="text-lg font-bold leading-snug flex items-center gap-2">
                {Icon && <Icon size={20} className="text-brand-primary shrink-0" aria-hidden="true" />}
                <span className="min-w-0 break-words">{title}</span>
              </h2>
            )}
            {subtitle && <p className="text-sm text-brand-text-dim mt-0.5">{subtitle}</p>}
          </div>
          <Button variant="ghost" size="icon" icon={X} aria-label={closeLabel} onClick={() => onClose?.()} />
        </div>
        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-5 pt-1 ${bodyClassName}`}
          style={footer ? undefined : { paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
        >
          {children}
        </div>
        {footer && (
          <div
            className="shrink-0 border-t border-brand-card-border px-5 py-3 flex flex-col-reverse sm:flex-row sm:justify-end gap-2"
            style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
          >
            {footer}
          </div>
        )}
      </Panel>
    </div>,
    document.body,
  );
}
