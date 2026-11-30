import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { dialogs } from './dialogs';

// Draws the toasts and the current confirm/ask dialog from ./dialogs. Mounted once, in main.jsx.
// Toasts sit above dialogs: at the top on phones (a dialog is a bottom sheet there), bottom on wider screens.

const TONES = {
  info: { icon: Info, cls: 'border-brand-card-border', iconCls: 'text-brand-secondary' },
  success: { icon: CheckCircle2, cls: 'border-green-500/30', iconCls: 'text-green-500' },
  error: { icon: AlertCircle, cls: 'border-red-500/40', iconCls: 'text-red-500' },
};

function Toasts({ toasts }) {
  return (
    <div
      aria-live="polite"
      className="fixed inset-x-0 z-[220] flex flex-col items-center gap-2 px-4 pointer-events-none top-[calc(0.75rem+env(safe-area-inset-top))] sm:top-auto sm:bottom-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      {toasts.map((t) => {
        const tone = TONES[t.tone] || TONES.info;
        const Icon = tone.icon;
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-3 w-full max-w-md bg-brand-card text-brand-text border ${tone.cls} rounded-xl shadow-lg px-4 py-3`}
          >
            <Icon size={18} className={`shrink-0 mt-0.5 ${tone.iconCls}`} />
            <p className="flex-1 text-sm whitespace-pre-line break-words">{t.message}</p>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dialogs.dismiss(t.id)}
              className="shrink-0 -m-2 p-2 text-brand-text-dim hover:text-brand-text rounded-lg"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Dialog({ dialog }) {
  const isAsk = dialog.kind === 'ask';
  const [text, setText] = useState(dialog.initial || '');
  const inputRef = useRef(null);
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);
  const blocked = isAsk && dialog.required && !text.trim();

  useEffect(() => {
    // Destructive confirms start on Cancel so a stray Enter doesn't delete anything.
    (isAsk ? inputRef : dialog.danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') dialogs.answer(isAsk ? null : false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAsk, dialog.danger]);

  const submit = (e) => {
    e.preventDefault();
    if (!blocked) dialogs.answer(isAsk ? text : true);
  };
  const cancel = () => dialogs.answer(isAsk ? null : false);
  const Input = dialog.multiline ? 'textarea' : 'input';

  return (
    <div className="fixed inset-0 z-[210] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/50" onClick={cancel} />
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialog.title ? `dlg-${dialog.id}-title` : undefined}
        aria-describedby={`dlg-${dialog.id}-msg`}
        className="relative w-full sm:max-w-md bg-brand-card text-brand-text border border-brand-card-border rounded-t-2xl sm:rounded-2xl shadow-xl p-5 max-h-[90dvh] overflow-y-auto"
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
      >
        {dialog.title && <h2 id={`dlg-${dialog.id}-title`} className="text-lg font-bold mb-2">{dialog.title}</h2>}
        <p id={`dlg-${dialog.id}-msg`} className={`text-sm whitespace-pre-line ${dialog.title ? 'text-brand-text-dim' : 'text-brand-text'}`}>{dialog.message}</p>
        {isAsk && (
          <Input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={dialog.placeholder || ''}
            aria-label={dialog.title || dialog.message}
            rows={dialog.multiline ? 3 : undefined}
            className="mt-3 w-full bg-brand-bg border border-brand-card-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        )}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-brand-card-border hover:bg-brand-bg"
          >
            {dialog.cancelLabel || 'Cancel'}
          </button>
          <button
            ref={confirmRef}
            type="submit"
            disabled={blocked}
            className={`px-4 py-2.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50 ${dialog.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-brand-primary hover:bg-brand-primary-hover'}`}
          >
            {dialog.confirmLabel || 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function DialogHost() {
  const state = useSyncExternalStore(dialogs.subscribe, dialogs.getState);
  return (
    <>
      <Toasts toasts={state.toasts} />
      {state.dialog && <Dialog key={state.dialog.id} dialog={state.dialog} />}
    </>
  );
}
