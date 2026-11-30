import { describe, it, expect } from 'vitest';
import { EVENTS } from '../../../functions/src/shared/staffMessages.mjs';
import { staffNotifyMatrix } from './staffNotifyMatrix';

const people = [
  { email: 'vineetha@x.in', name: 'Vineetha', isAdmin: true, phone: '919800000001' },
  { email: 'sathya@x.in', name: 'Sathya', isAdmin: true, phone: null },
  { email: 'arun@x.in', name: '', isAdmin: true, phone: '919800000003' },
  { email: 'lakshmi@x.in', name: 'Lakshmi', isAdmin: false, phone: '919800000004' },
];
const rowsOf = (m) => m.flatMap(s => s.rows);
const row = (m, event) => rowsOf(m).find(r => r.event === event);

describe('staffNotifyMatrix', () => {
  it('lists every event exactly once, grouped by situation in the agreed order', () => {
    const m = staffNotifyMatrix({ people });
    expect(rowsOf(m).map(r => r.event).sort()).toEqual(Object.keys(EVENTS).sort());
    expect(m.map(s => s.label)).toEqual([
      'Teacher asks for approval', 'Admin approves it', 'Admin sends it back',
      'Someone asks for access', 'Tamil birthdays (daily)', 'Teacher signs in',
    ]);
    expect(m[1].rows.map(r => r.event)).toEqual(['approvalOutcomeApproved', 'approvalDecidedApproved']);
  });

  it('sends admin messages to the named admins, flagging the one without a phone', () => {
    const a = row(staffNotifyMatrix({ people }), 'approvalRequested').audience;
    expect(a.kind).toBe('admins');
    expect(a.people.map(p => p.name)).toEqual(['Vineetha', 'Sathya', 'arun@x.in']);
    expect(a.people.map(p => p.hasPhone)).toEqual([true, false, true]);
    expect(a.missingPhone).toEqual(['Sathya']);
  });

  it('shows the Arattai group instead of admins when one is set', () => {
    const a = row(staffNotifyMatrix({ people, groupId: 'grp-1' }), 'accessRequest').audience;
    expect(a).toMatchObject({ kind: 'group', group: 'grp-1' });
    expect(a.people).toBeUndefined();
  });

  it('keeps teacher messages with the teacher, even when a group is set', () => {
    const m = staffNotifyMatrix({ people, groupId: 'grp-1' });
    expect(row(m, 'approvalOutcomeApproved').audience).toEqual({ kind: 'requester', text: 'The teacher who asked' });
    expect(row(m, 'approvalOutcomeReturned').audience.kind).toBe('requester');
    expect(row(m, 'signInCode').audience).toEqual({ kind: 'signer', text: 'That teacher' });
  });

  it('marks the FYI copies for admins', () => {
    const m = staffNotifyMatrix({ people });
    expect(row(m, 'approvalDecidedApproved').fyi).toBe(true);
    expect(row(m, 'approvalDecidedReturned').fyi).toBe(true);
    expect(row(m, 'approvalRequested').fyi).toBe(false);
  });

  it('marks only the sign-in code as not gated by the on/off switch', () => {
    const gated = Object.fromEntries(rowsOf(staffNotifyMatrix({ people })).map(r => [r.event, r.gated]));
    expect(gated.signInCode).toBe(false);
    expect(Object.entries(gated).filter(([, g]) => g).length).toBe(Object.keys(EVENTS).length - 1);
  });

  it('derives each row status from the template state, including old wording still sending', () => {
    const overrides = {
      approvalRequested: { arattai: { status: 'approved', templateId: 't1', pending: { templateId: 't2', status: 'under_review' } } },
      accessRequest: { arattai: { status: 'under_review', templateId: 't3' } },
    };
    const m = staffNotifyMatrix({ people, overrides });
    expect(row(m, 'approvalRequested').status.label).toMatch(/old wording still sending/);
    expect(row(m, 'accessRequest').status.label).toBe('Under review');
    expect(row(m, 'birthdays').status.label).toBe('Not submitted');
  });

  it('copes with people still loading', () => {
    const a = row(staffNotifyMatrix({ people: null }), 'approvalRequested').audience;
    expect(a).toEqual({ kind: 'admins', people: [], missingPhone: [], loading: true });
  });
});
