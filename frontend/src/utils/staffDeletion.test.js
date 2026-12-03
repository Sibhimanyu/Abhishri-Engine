import { describe, it, expect } from 'vitest';
import { deletionBlock } from './staffDeletion';

const left = { status: 'left', name: 'Tara' };

describe('deletionBlock', () => {
  it('allows deleting someone who has left and has no money records', () => {
    expect(deletionBlock({ profile: left, moneyRecords: 0, adminAccount: false })).toBeNull();
  });
  it('refuses while they are still active', () => {
    expect(deletionBlock({ profile: { name: 'Tara' }, moneyRecords: 0, adminAccount: false })).toMatch(/Mark them as left first/);
  });
  it('refuses when expenses or wallet entries point at them', () => {
    expect(deletionBlock({ profile: left, moneyRecords: 3, adminAccount: false })).toMatch(/expenses or wallet entries/);
  });
  it('refuses an admin account', () => {
    expect(deletionBlock({ profile: left, moneyRecords: 0, adminAccount: true })).toMatch(/admin/);
  });
});
