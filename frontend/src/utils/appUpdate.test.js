import { describe, it, expect, vi } from 'vitest';
import { createUpdateCheck, CHECK_GAP_MS } from './appUpdate';

const setup = ({ running = 'A', live = 'A' } = {}) => {
  let t = 0;
  const state = { live };
  const fetchLiveId = vi.fn(async () => state.live);
  const check = createUpdateCheck({ runningId: running, fetchLiveId, now: () => t });
  return { check, fetchLiveId, state, advance: (ms) => { t += ms; } };
};

describe('createUpdateCheck', () => {
  it('says no update while the live release is the one running', async () => {
    const { check } = setup();
    expect(await check.onNavigate()).toBe(false);
  });

  it('asks the server at most once per gap', async () => {
    const { check, fetchLiveId, advance } = setup();
    await check.onNavigate();
    await check.onNavigate();
    expect(fetchLiveId).toHaveBeenCalledTimes(1);
    advance(CHECK_GAP_MS);
    await check.onNavigate();
    expect(fetchLiveId).toHaveBeenCalledTimes(2);
  });

  it('finds a newer release, and from then on every navigation should load it', async () => {
    const { check, state, advance, fetchLiveId } = setup();
    await check.onNavigate();
    state.live = 'B';
    advance(CHECK_GAP_MS);
    expect(await check.onNavigate()).toBe(true);
    expect(await check.onNavigate()).toBe(true);
    expect(fetchLiveId).toHaveBeenCalledTimes(2);
  });

  it('a failed or empty check (offline, dev server) is not an update', async () => {
    const check = createUpdateCheck({ runningId: 'A', fetchLiveId: async () => { throw new Error('offline'); }, now: () => 0 });
    expect(await check.onNavigate()).toBe(false);
    const empty = createUpdateCheck({ runningId: 'A', fetchLiveId: async () => null, now: () => 0 });
    expect(await empty.onNavigate()).toBe(false);
  });

  it('does nothing when the running build has no id (dev)', async () => {
    const fetchLiveId = vi.fn(async () => 'B');
    const check = createUpdateCheck({ runningId: undefined, fetchLiveId, now: () => 0 });
    expect(await check.onNavigate()).toBe(false);
    expect(fetchLiveId).not.toHaveBeenCalled();
  });
});
