import { describe, it, expect, vi } from 'vitest';
import { isStaleChunkError, reloadOnceForStaleChunk, RELOAD_COOLDOWN_MS } from './staleChunk';

describe('isStaleChunkError', () => {
  it.each([
    ['WebKit missing chunk', 'Importing a module script failed.'],
    ['WebKit html-for-js (SPA rewrite)', "'text/html' is not a valid JavaScript MIME type."],
    ['Chromium', 'Failed to fetch dynamically imported module: /assets/Reports-abc.js'],
    ['Firefox', 'error loading dynamically imported module: /assets/Reports-abc.js'],
    ['Firefox mime', "'text/html' is a disallowed MIME type"],
    ['webpack', 'Loading chunk 12 failed.'],
    ['Vite css', 'Unable to preload CSS for /assets/Reports.css'],
  ])('matches %s', (_n, message) => {
    expect(isStaleChunkError(new TypeError(message))).toBe(true);
  });

  it('matches by error name and plain strings', () => {
    const e = new Error('boom');
    e.name = 'ChunkLoadError';
    expect(isStaleChunkError(e)).toBe(true);
    expect(isStaleChunkError('Importing a module script failed.')).toBe(true);
  });

  it('does not match real render errors', () => {
    expect(isStaleChunkError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isStaleChunkError(new Error('Failed to fetch'))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
  });
});

describe('reloadOnceForStaleChunk', () => {
  const memStorage = () => {
    const m = {};
    return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } };
  };

  it('reloads once, then not again within the cooldown, then again after it', () => {
    const storage = memStorage();
    const reload = vi.fn();
    expect(reloadOnceForStaleChunk({ now: 1000, storage, reload })).toBe(true);
    expect(reloadOnceForStaleChunk({ now: 1000 + RELOAD_COOLDOWN_MS - 1, storage, reload })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadOnceForStaleChunk({ now: 1000 + RELOAD_COOLDOWN_MS, storage, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('never reloads when storage is unavailable (no loop guard possible)', () => {
    const reload = vi.fn();
    const storage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    expect(reloadOnceForStaleChunk({ now: 5, storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
