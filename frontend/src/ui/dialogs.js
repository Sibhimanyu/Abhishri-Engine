// In-app replacements for window.alert / confirm / prompt, usable from any event handler:
//
//   notify('Saved', 'success')                  toast; tone: info | success | error
//   if (!(await confirm('Delete this?'))) return;
//   const reason = await ask({ message: 'Why?', required: true });   // string, or null if cancelled
//
// confirm and ask also take { title, message, confirmLabel, cancelLabel, danger }; ask adds
// { placeholder, initial, required, multiline }. Dialogs queue and show one at a time.
// <DialogHost /> (mounted once in main.jsx) draws whatever this store holds.

const TOAST_MS = { info: 4000, success: 3500, error: 7000 };

export function createDialogs({ setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let state = { toasts: [], dialog: null };
  const queue = [];
  const timers = new Map();
  const listeners = new Set();
  let nextId = 1;

  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn(state));
  };

  function dismiss(id) {
    clearTimer(timers.get(id));
    timers.delete(id);
    set({ toasts: state.toasts.filter((t) => t.id !== id) });
  }

  function notify(message, tone = 'info') {
    const id = nextId++;
    const text = message instanceof Error ? message.message : String(message ?? '');
    set({ toasts: [...state.toasts, { id, message: text, tone }] });
    timers.set(id, setTimer(() => dismiss(id), TOAST_MS[tone] ?? TOAST_MS.info));
    return id;
  }

  const showNext = () => set({ dialog: queue[0] || null });

  function open(kind, opts) {
    const o = typeof opts === 'string' ? { message: opts } : { ...opts };
    return new Promise((resolve) => {
      queue.push({ id: nextId++, kind, ...o, resolve });
      if (queue.length === 1) showNext();
    });
  }

  function answer(value) {
    const d = queue.shift();
    if (!d) return;
    if (d.kind === 'confirm') d.resolve(value === true);
    else {
      const text = typeof value === 'string' ? value.trim() : null;
      d.resolve(text === null || (d.required && !text) ? null : text);
    }
    showNext();
  }

  return {
    notify,
    dismiss,
    confirm: (opts) => open('confirm', opts),
    ask: (opts) => open('ask', opts),
    answer,
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

export const dialogs = createDialogs();
export const { notify, confirm, ask } = dialogs;
