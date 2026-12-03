import test from 'node:test';
import assert from 'node:assert/strict';
import { isEmailOnlyAccess } from './signInRules.mjs';

test('admins and PRO are email-only; teachers and people without access are not', () => {
  assert.equal(isEmailOnlyAccess({ isAdmin: true }), true);
  assert.equal(isEmailOnlyAccess({ role: 'admin' }), true);
  assert.equal(isEmailOnlyAccess({ role: 'pro' }), true);
  assert.equal(isEmailOnlyAccess({ role: 'teacher' }), false);
  assert.equal(isEmailOnlyAccess(null), false);
});

import { arattaiRoleFor } from './signInRules.mjs';

test('Arattai role: staff only when appRole says staff, otherwise teacher; never admin or pro', () => {
  assert.equal(arattaiRoleFor({ appRole: 'staff' }), 'staff');
  assert.equal(arattaiRoleFor({ appRole: 'teacher' }), 'teacher');
  assert.equal(arattaiRoleFor({}), 'teacher');
  assert.equal(arattaiRoleFor(null), 'teacher');
  for (const bad of ['admin', 'pro', 'Staff', true, 1]) assert.equal(arattaiRoleFor({ appRole: bad }), 'teacher');
});
