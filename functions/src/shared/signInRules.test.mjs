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
