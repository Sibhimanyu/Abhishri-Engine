import { describe, it, expect } from 'vitest';
import { assetRefs, planRetention } from './retention.mjs';

describe('assetRefs', () => {
  it('finds hashed build files referenced from html, js and css', () => {
    const html = '<script src="/assets/index-AB12cd34.js"></script><link href="/assets/index-CD34ef56.css">';
    const js = 'const m=["assets/Reports-EF56gh78.js","assets/Reports-GH78ij90.css"];import("./Chunk-IJ90kl12.js")';
    expect([...assetRefs(html)].sort()).toEqual(['index-AB12cd34.js', 'index-CD34ef56.css']);
    expect([...assetRefs(js)].sort()).toEqual(['Chunk-IJ90kl12.js', 'Reports-EF56gh78.js', 'Reports-GH78ij90.css']);
  });

  it('ignores names that are not build files', () => {
    expect([...assetRefs('see "./config.json" and "assets/" alone')]).toEqual([]);
  });
});

describe('planRetention', () => {
  const rel = (id, files) => ({ id, at: `2026-11-${id}`, files });

  it('puts the new release first and keeps the previous ones up to the limit', () => {
    const previous = { releases: [rel('03', ['c.js']), rel('02', ['b.js']), rel('01', ['a.js'])] };
    const { manifest } = planRetention({ previous, current: ['d.js'], releaseId: '04', at: '2026-11-04', keep: 3 });
    expect(manifest.releases.map((r) => r.id)).toEqual(['04', '03', '02']);
  });

  it('downloads only files of kept releases that this build does not already have', () => {
    const previous = { releases: [rel('02', ['shared.js', 'old-b.js']), rel('01', ['old-a.js'])] };
    const { download } = planRetention({ previous, current: ['shared.js', 'new.js'], releaseId: '03', at: 'x', keep: 3 });
    expect(download.sort()).toEqual(['old-a.js', 'old-b.js']);
  });

  it('drops files that belong only to releases past the limit', () => {
    const previous = { releases: [rel('02', ['b.js']), rel('01', ['a.js'])] };
    const { download } = planRetention({ previous, current: ['c.js'], releaseId: '03', at: 'x', keep: 2 });
    expect(download).toEqual(['b.js']);
  });

  it('works on the very first run (no previous manifest)', () => {
    const { manifest, download } = planRetention({ previous: null, current: ['a.js'], releaseId: '01', at: 'x', keep: 5 });
    expect(download).toEqual([]);
    expect(manifest.releases).toEqual([{ id: '01', at: 'x', files: ['a.js'] }]);
  });
});
