import { describe, it, expect } from 'vitest';
import { templateStatus } from './StaffMessageWording';

const wording = { title: 't', body: 'b' };
const approved = { templateId: '7', status: 'approved', submittedText: wording };

describe('templateStatus with a pending new version', () => {
  it('says the old wording is still sending while the new one is under review', () => {
    const at = { toDate: () => new Date(2026, 10, 30, 9, 0) };
    const s = templateStatus(wording, { ...approved, pending: { templateId: '8', status: 'under_review', submittedAt: at } });
    expect(s.label).toMatch(/^Approved \(old wording still sending\) · new wording under review since /);
    expect(s.tone).toBe('amber');
  });
  it('shows why the new wording was rejected', () => {
    const s = templateStatus(wording, { ...approved, pending: { templateId: '8', status: 'rejected', rejectedReason: 'Too long' } });
    expect(s.label).toBe('Approved (old wording still sending) · new wording rejected: Too long');
    expect(s.tone).toBe('red');
  });
  it('is plain Approved with no pending version', () => {
    expect(templateStatus(wording, approved).label).toBe('Approved');
  });
});
