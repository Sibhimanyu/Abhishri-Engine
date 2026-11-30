import { describe, it, expect } from 'vitest';
import { isChunkLoadError } from './chunkLoad';

describe('isChunkLoadError', () => {
  it.each([
    ['WebKit missing chunk', 'Importing a module script failed.'],
    ['WebKit html-for-js (SPA rewrite)', "'text/html' is not a valid JavaScript MIME type."],
    ['Chromium', 'Failed to fetch dynamically imported module: /assets/Reports-abc.js'],
    ['Firefox', 'error loading dynamically imported module: /assets/Reports-abc.js'],
    ['Firefox mime', "'text/html' is a disallowed MIME type"],
    ['webpack', 'Loading chunk 12 failed.'],
    ['Vite css', 'Unable to preload CSS for /assets/Reports.css'],
  ])('matches %s', (_n, message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it('matches by error name and plain strings', () => {
    const e = new Error('boom');
    e.name = 'ChunkLoadError';
    expect(isChunkLoadError(e)).toBe(true);
    expect(isChunkLoadError('Importing a module script failed.')).toBe(true);
  });

  it('does not match real render errors', () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isChunkLoadError(new Error('Failed to fetch'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});
