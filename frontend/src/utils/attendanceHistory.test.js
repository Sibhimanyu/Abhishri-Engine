import { describe, it, expect } from 'vitest';
import { summarize } from './attendanceHistory';

const child = { id: 's1', name: 'Asha' };
const days = {
  '2026-11-02': { s1: { status: 'present' }, s2: { status: 'absent', note: 'x' } },
  '2026-11-03': { s1: { status: 'present' } },
  '2026-11-04': { s1: { status: 'absent', note: 'Fever' } },
  '2026-11-05': { s1: { status: 'late', note: 'Bus broke down' } },
};

describe('summarize counts', () => {
  it('counts marked days by status for one person only', () => {
    expect(summarize(days, child)).toMatchObject({ present: 2, absent: 1, late: 1, total: 4 });
  });
});

describe('summarize marked list', () => {
  it('lists absent and late days newest first with their reasons, skipping present days', () => {
    expect(summarize(days, child).marked).toEqual([
      { date: '2026-11-05', status: 'late', note: 'Bus broke down' },
      { date: '2026-11-04', status: 'absent', note: 'Fever' },
    ]);
  });
});

describe('summarize with gaps in the data', () => {
  it('gives an empty note for older marks saved without a reason', () => {
    const old = { '2026-10-01': { s1: { status: 'absent' } } };
    expect(summarize(old, child).marked).toEqual([{ date: '2026-10-01', status: 'absent', note: '' }]);
  });

  it('does not count unmarked days, or people with no marks at all', () => {
    expect(summarize({ '2026-11-02': {}, '2026-11-03': { s9: { status: 'present' } } }, child))
      .toEqual({ present: 0, absent: 0, late: 0, total: 0, marked: [] });
    expect(summarize({}, child).total).toBe(0);
  });
});

describe('summarize enrolment', () => {
  const left = { id: 's1', enrollmentStatus: 'discontinued', discontinuation: { effectiveDate: '2026-11-03' } };

  it('ignores marks after the exit date but keeps the exit day', () => {
    const r = summarize(days, left);
    expect(r).toMatchObject({ present: 2, absent: 0, late: 0, total: 2 });
    expect(r.marked).toEqual([]);
  });

  it('ignores marks inside an earlier absence before re-enrolment', () => {
    const back = {
      id: 's1',
      discontinuationHistory: [{ effectiveDate: '2026-11-02', reEnrolledOn: '2026-11-05' }],
    };
    const r = summarize(days, back);
    expect(r).toMatchObject({ present: 1, absent: 0, late: 1, total: 2 });
    expect(r.marked).toEqual([{ date: '2026-11-05', status: 'late', note: 'Bus broke down' }]);
  });

  it('counts every marked day for staff, who have no enrolment', () => {
    const staff = { id: 's1', enrollmentStatus: 'discontinued' };
    expect(summarize(days, staff, { staff: true }).total).toBe(4);
  });
});
