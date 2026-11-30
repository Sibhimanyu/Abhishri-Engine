import { describe, it, expect, vi } from 'vitest';
import { createDialogs } from './dialogs';

const fakeTimers = () => {
  const pending = new Map();
  let next = 1;
  return {
    setTimer: (fn, ms) => { const id = next++; pending.set(id, { fn, ms }); return id; },
    clearTimer: (id) => pending.delete(id),
    fire: () => { for (const [id, t] of [...pending]) { pending.delete(id); t.fn(); } },
    delays: () => [...pending.values()].map((t) => t.ms),
  };
};

describe('notify', () => {
  it('shows a toast with a tone and removes it after its delay', () => {
    const t = fakeTimers();
    const d = createDialogs(t);
    d.notify('Saved', 'success');
    expect(d.getState().toasts).toMatchObject([{ message: 'Saved', tone: 'success' }]);
    t.fire();
    expect(d.getState().toasts).toEqual([]);
  });

  it('defaults to info, and keeps errors up longer', () => {
    const t = fakeTimers();
    const d = createDialogs(t);
    d.notify('Hello');
    d.notify('Failed', 'error');
    expect(d.getState().toasts.map((x) => x.tone)).toEqual(['info', 'error']);
    const [info, error] = t.delays();
    expect(error).toBeGreaterThan(info);
  });

  it('can be dismissed early, and tells subscribers', () => {
    const t = fakeTimers();
    const d = createDialogs(t);
    const seen = vi.fn();
    d.subscribe(seen);
    const id = d.notify('x');
    d.dismiss(id);
    expect(d.getState().toasts).toEqual([]);
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it('accepts an Error and shows its message', () => {
    const d = createDialogs(fakeTimers());
    d.notify(new Error('Network down'), 'error');
    expect(d.getState().toasts[0].message).toBe('Network down');
  });
});

describe('confirm', () => {
  it('resolves true when confirmed and false when cancelled', async () => {
    const d = createDialogs(fakeTimers());
    const yes = d.confirm('Delete it?');
    expect(d.getState().dialog).toMatchObject({ kind: 'confirm', message: 'Delete it?' });
    d.answer(true);
    await expect(yes).resolves.toBe(true);
    const no = d.confirm({ title: 'Remove', message: 'Sure?', confirmLabel: 'Remove', danger: true });
    expect(d.getState().dialog).toMatchObject({ title: 'Remove', confirmLabel: 'Remove', danger: true });
    d.answer(false);
    await expect(no).resolves.toBe(false);
    expect(d.getState().dialog).toBeNull();
  });

  it('queues dialogs and shows them one at a time', async () => {
    const d = createDialogs(fakeTimers());
    const a = d.confirm('A');
    const b = d.confirm('B');
    expect(d.getState().dialog.message).toBe('A');
    d.answer(true);
    expect(d.getState().dialog.message).toBe('B');
    d.answer(false);
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(false);
  });
});

describe('ask', () => {
  it('resolves the trimmed text, or null when cancelled', async () => {
    const d = createDialogs(fakeTimers());
    const p = d.ask({ message: 'Why?' });
    expect(d.getState().dialog).toMatchObject({ kind: 'ask', message: 'Why?' });
    d.answer('  wrong amount ');
    await expect(p).resolves.toBe('wrong amount');
    const q = d.ask('Why?');
    d.answer(null);
    await expect(q).resolves.toBeNull();
  });

  it('treats blank as cancel when an answer is required', async () => {
    const d = createDialogs(fakeTimers());
    const p = d.ask({ message: 'Reason', required: true });
    d.answer('   ');
    await expect(p).resolves.toBeNull();
  });
});
