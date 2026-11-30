import { describe, it, expect } from 'vitest';
import { isNotifyOff, heldBack } from './staffNotifyStatus';

const at = (iso) => ({ toDate: () => new Date(iso) });
const off = (iso) => ({ at: at(iso), results: { arattai: { status: 'off' } } });
const sent = (iso) => ({ at: at(iso), results: { arattai: { status: 'sent' } } });

describe('isNotifyOff', () => {
  it('is off when the settings document is missing (the production case)', () => {
    expect(isNotifyOff(undefined)).toBe(true);
    expect(isNotifyOff(null)).toBe(true);
  });
  it('is off unless enabled is exactly true', () => {
    expect(isNotifyOff({})).toBe(true);
    expect(isNotifyOff({ enabled: false })).toBe(true);
    expect(isNotifyOff({ enabled: 'yes' })).toBe(true);
    expect(isNotifyOff({ enabled: true })).toBe(false);
  });
});

describe('heldBack', () => {
  it('counts only off entries and finds the oldest', () => {
    const r = heldBack([off('2026-11-25T10:00:00Z'), sent('2026-11-20T10:00:00Z'), off('2026-11-22T10:00:00Z')]);
    expect(r.count).toBe(2);
    expect(r.since.toISOString()).toBe('2026-11-22T10:00:00.000Z');
  });
  it('is empty when nothing was held back', () => {
    expect(heldBack([sent('2026-11-20T10:00:00Z')])).toEqual({ count: 0, since: null });
    expect(heldBack([])).toEqual({ count: 0, since: null });
  });
  it('tolerates entries with no timestamp yet', () => {
    const r = heldBack([{ results: { arattai: { status: 'off' } } }, off('2026-11-22T10:00:00Z')]);
    expect(r.count).toBe(2);
    expect(r.since.toISOString()).toBe('2026-11-22T10:00:00.000Z');
  });
});
