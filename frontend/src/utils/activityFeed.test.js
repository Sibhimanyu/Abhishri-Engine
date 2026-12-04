import { describe, it, expect } from 'vitest';
import { fromAudit, fromNotification, emptySources, addPage, mergedRows, visibleRows, nextFetch, hasMore, matches, rangeBounds, failSource } from './activityFeed';

const F = { kind: 'all', area: 'all', person: '', search: '' };
const row = (kind, at) => ({ id: `${kind}${at}`, kind, at, who: 'x', area: 'a', search: '' });
const page = (state, source, ats, size = 3) => addPage(state, source, ats.map((t) => row(source, t)), 'cur', size);

describe('normalising', () => {
  it('audit entry keeps action, module, who, target, details', () => {
    const r = fromAudit('1', { action: 'UPDATE', module: 'Fees', targetName: 'Asha', performedBy: 'a@x.in', timestamp: 5000, details: { changed: ['amount'] } });
    expect(r).toMatchObject({ kind: 'change', at: 5000, title: 'Updated a fee entry', who: 'a@x.in', target: 'Asha', areaLabel: 'Fees' });
    expect(r.json).toEqual({ changed: ['amount'] });
    expect(r.search).toContain('amount');
  });
  it('old notification entries are Arattai staff notifications by System', () => {
    const r = fromNotification('1', { at: 7000, kind: 'access request', title: 'Meena asked', audience: 'admins', results: { arattai: { status: 'sent' } } });
    expect(r).toMatchObject({ kind: 'message', who: 'System', area: 'src:staff', status: 'sent', target: 'admins' });
    expect(r.badges).toEqual(['Message', 'Arattai', 'Staff notification']);
  });
  it('maps sources to areas', () => {
    expect(fromNotification('1', { at: 1, source: 'broadcast', channel: 'arattai', results: {} }).area).toBe('src:inbox');
    expect(fromNotification('1', { at: 1, source: 'whatsapp', channel: 'whatsapp', results: { whatsapp: { status: 'failed', error: 'x' } } }).area).toBe('src:whatsapp');
  });
});

describe('merge and paging', () => {
  it('holds back rows that an unread page could still precede', () => {
    let s = emptySources();
    s = page(s, 'audit', [100, 90, 80]);   // more to read, oldest 80
    s = page(s, 'notify', [95, 70, 60]);   // more to read, oldest 60
    // frontier is 80: nothing older than 80 is certain yet
    expect(mergedRows(s, F).map((r) => r.at)).toEqual([100, 95, 90, 80]);
  });
  it('shows everything once a source is exhausted', () => {
    let s = emptySources();
    s = page(s, 'audit', [100, 90]);       // short page: done
    s = page(s, 'notify', [95, 70, 60]);   // more
    expect(mergedRows(s, F).map((r) => r.at)).toEqual([100, 95, 90, 70, 60]);
  });
  it('reads next from the source holding the frontier back', () => {
    let s = emptySources();
    s = page(s, 'audit', [100, 90, 80]);
    s = page(s, 'notify', [95, 70, 60]);
    expect(nextFetch(s, F, { want: 99, loadMore: true })).toBe('audit');
  });
  it('reads unread sources first and stops when enough is visible', () => {
    let s = emptySources();
    expect(nextFetch(s, F)).toBe('audit');
    s = page(s, 'audit', [100, 90, 80]);
    expect(nextFetch(s, F)).toBe('notify');
    s = page(s, 'notify', [95, 94, 93]);
    expect(nextFetch(s, F, { want: 3 })).toBeNull();
    expect(nextFetch(s, F, { want: 3, loadMore: true })).toBe('notify');
  });
  it('reads only the source the kind filter needs, and ignores the other', () => {
    let s = emptySources();
    const changes = { ...F, kind: 'changes' };
    expect(nextFetch(s, changes)).toBe('audit');
    s = page(s, 'audit', [10, 9]);
    expect(nextFetch(s, changes)).toBeNull();
    expect(hasMore(s, changes)).toBe(false);
    expect(hasMore(s, F)).toBe(true);
  });
  it('a failed source adds nothing and is not waited for', () => {
    let s = failSource(emptySources(), 'notify');
    s = page(s, 'audit', [5, 4]);
    expect(mergedRows(s, F).map((r) => r.at)).toEqual([5, 4]);
    expect(nextFetch(s, F)).toBeNull();
  });
  it('with a filter, reads ahead until enough matches, up to the cap', () => {
    let s = emptySources();
    s = page(s, 'audit', [3, 2, 1], 3); s = page(s, 'notify', [], 3);
    const filtered = { ...F, search: 'zzz' };
    expect(nextFetch(s, filtered, { want: 25 })).toBe('audit');
    const big = Array.from({ length: 300 }, (_, i) => 1000 - i);
    s = emptySources(); s = page(s, 'audit', big, 300); s = page(s, 'notify', [], 300);
    expect(nextFetch(s, filtered, { want: 25 })).toBeNull();
    expect(nextFetch(s, filtered, { want: 25, loadMore: true })).toBe('audit');
  });
});

describe('filters', () => {
  const change = fromAudit('1', { action: 'UPDATE', module: 'Fees', targetName: 'Asha', performedBy: 'Sathya@x.in', timestamp: 100 });
  const msg = fromNotification('2', { at: 200, source: 'sign-in code', channel: 'arattai', title: 'Sign-in code', audience: '+91 98••• ••344', results: { arattai: { status: 'sent' } } });
  it('kind, area, person and search', () => {
    expect(matches(change, { ...F, kind: 'messages' })).toBe(false);
    expect(matches(msg, { ...F, kind: 'messages' })).toBe(true);
    expect(matches(change, { ...F, area: 'mod:Fees' })).toBe(true);
    expect(matches(msg, { ...F, area: 'mod:Fees' })).toBe(false);
    expect(matches(msg, { ...F, area: 'src:code' })).toBe(true);
    expect(matches(change, { ...F, person: 'sathya' })).toBe(true);
    expect(matches(msg, { ...F, person: 'sathya' })).toBe(false);
    expect(matches(msg, { ...F, search: '••344' })).toBe(true);
    expect(matches(change, { ...F, search: 'asha' })).toBe(true);
  });
  it('date bounds', () => {
    expect(matches(change, { ...F, from: 150 })).toBe(false);
    expect(matches(change, { ...F, to: 150 })).toBe(true);
    const s = page(page(emptySources(), 'audit', [], 3), 'notify', [], 3);
    expect(visibleRows(s, F)).toEqual([]);
  });
  it('range presets', () => {
    const now = new Date(2026, 11, 4, 15).getTime();
    expect(new Date(rangeBounds('today', '', '', now).from).getDate()).toBe(4);
    expect(new Date(rangeBounds('7d', '', '', now).from).getDate()).toBe(28);
    const c = rangeBounds('custom', '2026-12-01', '2026-12-02');
    expect(c.to - c.from).toBeGreaterThan(86400000);
    expect(rangeBounds('all')).toEqual({});
  });
});
