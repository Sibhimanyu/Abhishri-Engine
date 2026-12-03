import { describe, it, expect } from 'vitest';
import { access, resolvePermissions } from './access';

// Live permission_groups values, from docs/roles-and-permissions.md ("Live values").
const GROUPS = {
  pro: {
    staff_directory: { view: true, manage: true },
    student_directory: { view: true, manage: true },
    attendance: { view: true, mark: true, edit: true },
    fees_accounting: { trans_add: true, trans_void: true, exp_own: true, wallet_view_own: true },
    smart_campus: { view: true, control: true },
  },
  teacher: {
    student_directory: { view: true },
    attendance: { view: true, mark: true },
  },
  staff: {
    staff_directory: { view: true },
    student_directory: { view: true },
    attendance: { view: true },
    fees_accounting: { exp_own: true, wallet_view_own: true },
  },
  coordinator: {
    staff_directory: { view: true, manage: true },
    student_directory: { view: true, manage: true },
    attendance: { view: true, mark: true, edit: true },
    fees_accounting: { view: true, view_dashboard: true, ledger: true, exp_own: true, wallet_view_own: true },
    whatsapp_sender: { access: true, broadcast: true },
    smart_campus: { view: true },
  },
};

// What AuthContext hands the app: the access record plus resolved permissions.
const userOf = (role, extra = {}) => {
  const record = { role, ...extra };
  return { ...record, permissions: resolvePermissions(record, GROUPS[role] ?? null) };
};

const ACTIONS = [
  ['staff_directory', 'view'], ['staff_directory', 'manage'], ['staff_directory', 'delete'],
  ['student_directory', 'view'], ['student_directory', 'manage'], ['student_directory', 'delete'],
  ['attendance', 'view'], ['attendance', 'mark'], ['attendance', 'edit'],
  ['fees_accounting', 'view'], ['fees_accounting', 'view_dashboard'], ['fees_accounting', 'ledger'],
  ['fees_accounting', 'config'], ['fees_accounting', 'trans_add'], ['fees_accounting', 'trans_void'],
  ['fees_accounting', 'trans_delete'], ['fees_accounting', 'exp_own'], ['fees_accounting', 'exp_all'],
  ['fees_accounting', 'wallet_view_own'],
  ['whatsapp_sender', 'access'], ['whatsapp_sender', 'broadcast'], ['whatsapp_sender', 'manage'],
  ['arattai_sender', 'access'],
  ['smart_campus', 'view'], ['smart_campus', 'control'], ['smart_campus', 'config'],
];

describe('access(userData).can: one table per role', () => {
  for (const role of Object.keys(GROUPS)) {
    it(`${role} can exactly what its group grants`, () => {
      const a = access(userOf(role));
      for (const [m, act] of ACTIONS) {
        expect(a.can(m, act), `${role} ${m}.${act}`).toBe(GROUPS[role][m]?.[act] === true);
      }
    });
  }

  it('an admin (isAdmin) can do everything', () => {
    const a = access({ isAdmin: true, permissions: true });
    for (const [m, act] of ACTIONS) expect(a.can(m, act)).toBe(true);
    expect(a.isAdmin).toBe(true);
  });

  it("role 'admin' without the flag is an admin too, as on the server and in the rules", () => {
    const a = access({ role: 'admin', permissions: true });
    expect(a.isAdmin).toBe(true);
    expect(a.can('fees_accounting', 'trans_delete')).toBe(true);
  });

  it('a role with no permission_groups document gets nothing', () => {
    const a = access(userOf('librarian'));
    for (const [m, act] of ACTIONS) expect(a.can(m, act)).toBe(false);
  });

  it('direct grants on the access record add to the group, never take away', () => {
    const a = access(userOf('teacher', { permissions: { fees_accounting: { exp_own: true }, attendance: { mark: false } } }));
    expect(a.can('fees_accounting', 'exp_own')).toBe(true);
    expect(a.can('attendance', 'mark')).toBe(true);
  });

  it('no user, no access', () => {
    expect(access(null).can('student_directory', 'view')).toBe(false);
    expect(access(undefined).isAdmin).toBe(false);
  });
});

describe('access(userData).canAny', () => {
  it('is true when any listed action is granted', () => {
    const a = access(userOf('staff'));
    expect(a.canAny('fees_accounting', 'view', 'exp_own')).toBe(true);
    expect(a.canAny('fees_accounting', 'view', 'ledger')).toBe(false);
  });
});

describe('access(userData).fees', () => {
  it('PRO is fee entry only', () => {
    const f = access(userOf('pro')).fees;
    expect(f.canLog).toBe(true);
    expect(f.canVoid).toBe(true);
    expect(f.canSeeTotals).toBe(false);
    expect(f.canOpenFeeCollection).toBe(true);
  });
  it('a teacher has no fee access', () => {
    expect(access(userOf('teacher')).fees.canOpenFeeCollection).toBe(false);
  });
  it('an admin has all of it', () => {
    const f = access({ isAdmin: true, permissions: true }).fees;
    expect(f.canConfig && f.canSeeTotals && f.canLog).toBe(true);
  });
});

describe('access(userData).channel', () => {
  it('coordinator can use WhatsApp but not Arattai', () => {
    const a = access(userOf('coordinator'));
    expect(a.channel('whatsapp')).toEqual({ any: true, access: true, broadcast: true, manage: false });
    expect(a.channel('arattai').any).toBe(false);
  });
  it('an admin can use every channel', () => {
    expect(access({ isAdmin: true, permissions: true }).channel('arattai'))
      .toEqual({ any: true, access: true, broadcast: true, manage: true });
  });
  it('an unknown channel gives nothing', () => {
    expect(access(userOf('coordinator')).channel('sms').any).toBe(false);
  });
});

describe('resolvePermissions', () => {
  it('is true for admins', () => {
    expect(resolvePermissions({ isAdmin: true }, null)).toBe(true);
    expect(resolvePermissions({ role: 'admin' }, null)).toBe(true);
  });
  it('is the direct grants alone when the group is missing', () => {
    expect(resolvePermissions({ role: 'x' }, null)).toEqual({});
    expect(resolvePermissions({ role: 'x', permissions: { attendance: { view: true } } }, null))
      .toEqual({ attendance: { view: true } });
  });
});
