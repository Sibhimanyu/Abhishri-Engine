import { describe, it, expect } from 'vitest';
import { accessRoleOf, planRoleChange, effectiveAccess, roleIsEmailOnly, accessDocData, accessAuditEntry } from './userAccess';

describe('userAccess', () => {
  it('shows Super Admin (isAdmin) people as Admin', () => {
    expect(accessRoleOf({ role: 'teacher', isAdmin: true })).toBe('admin');
    expect(accessRoleOf({ role: 'admin' })).toBe('admin');
    expect(accessRoleOf({ role: 'pro' })).toBe('pro');
    expect(accessRoleOf({})).toBe('staff');
    expect(accessRoleOf(null)).toBeNull();
  });

  it('planRoleChange: null when nothing changes', () => {
    expect(planRoleChange({ role: 'teacher', isAdmin: false }, 'teacher')).toBeNull();
    expect(planRoleChange({ role: 'teacher', isAdmin: true }, 'admin')).toBeNull();
  });

  it('planRoleChange: picking a lower role clears isAdmin; Admin keeps the flag', () => {
    expect(planRoleChange({ role: 'admin', isAdmin: true }, 'teacher')).toEqual({ role: 'teacher', isAdmin: false });
    expect(planRoleChange({ role: 'pro', isAdmin: false }, 'admin')).toEqual({ role: 'admin', isAdmin: false });
    expect(planRoleChange({ role: 'pro', isAdmin: true }, 'admin')).toBeNull();
  });

  it('effectiveAccess drives the email-only rule', () => {
    const teacher = { role: 'teacher' };
    expect(effectiveAccess(teacher, 'pro')).toMatchObject({ role: 'pro' });
    expect(roleIsEmailOnly('pro')).toBe(true);
    expect(roleIsEmailOnly('admin')).toBe(true);
    expect(roleIsEmailOnly('teacher')).toBe(false);
    expect(effectiveAccess({ role: 'admin', isAdmin: true }, 'teacher')).toMatchObject({ role: 'teacher', isAdmin: false });
  });

  it('writes the fields User Access writes, and logs before/after', () => {
    expect(accessDocData({ email: 'a@b.in', displayName: undefined, role: 'pro', isAdmin: 0, now: 'T' }))
      .toEqual({ email: 'a@b.in', displayName: '', role: 'pro', isAdmin: false, updatedAt: 'T' });
    const e = accessAuditEntry({ email: 'a@b.in', role: 'pro', isAdmin: false, existing: { role: 'teacher' }, performedBy: 'x@y.in' });
    expect(e).toMatchObject({ action: 'USER_ACCESS_UPDATED', targetId: 'a@b.in', targetName: 'a@b.in', details: { role: { from: 'teacher', to: 'pro' }, isAdmin: { from: false, to: false } } });
    expect(accessAuditEntry({ email: 'a@b.in', role: 'teacher', existing: null, performedBy: 'x' }).action).toBe('USER_ACCESS_CREATED');
  });
});

import { arattaiAccessOptions, appRoleFor } from './userAccess';

describe('Arattai roles', () => {
  it('offers Teacher and Staff; Front office and Admin are shut with the email-only reason', () => {
    const o = arattaiAccessOptions();
    expect(o.map((r) => [r.value, !!r.disabled])).toEqual([['teacher', false], ['staff', false], ['pro', true], ['admin', true]]);
    expect(o[2].reason).toMatch(/email only/);
  });
  it('appRoleFor keeps only teacher/staff', () => {
    expect(appRoleFor('staff')).toBe('staff');
    expect(appRoleFor('teacher')).toBe('teacher');
    expect(appRoleFor('admin')).toBeUndefined();
    expect(appRoleFor('pro')).toBeUndefined();
  });
});
