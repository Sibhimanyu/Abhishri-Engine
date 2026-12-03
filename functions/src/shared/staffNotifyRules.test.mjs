import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationsFor, isAdminUser } from './staffNotifyRules.mjs';

const ids = (o) => notificationsFor(o).map((n) => n.id);

test('admins get approvals, access requests and birthdays directly, plus their own outcomes', () => {
  assert.deepEqual(ids({ isAdmin: true }), ['menuApprovals', 'reportApprovals', 'accessRequests', 'birthdays', 'ownApprovals']);
  assert.ok(notificationsFor({ isAdmin: true }).every((n) => n.via === 'direct'));
});
test('others only get the outcome of what they asked for', () => {
  assert.deepEqual(ids({ isAdmin: false }), ['ownApprovals']);
});
test('with an admins group, the admin items go to the group, not the person', () => {
  const n = notificationsFor({ isAdmin: true, groupId: 'g1' });
  assert.deepEqual(n.filter((x) => x.via === 'group').map((x) => x.id), ['menuApprovals', 'reportApprovals', 'accessRequests', 'birthdays']);
  assert.equal(n.find((x) => x.id === 'ownApprovals').via, 'direct');
});
test('nothing while notifications are off', () => {
  assert.deepEqual(notificationsFor({ isAdmin: true, enabled: false }), []);
});
test('isAdminUser matches the flag or the admin role', () => {
  assert.equal(isAdminUser({ isAdmin: true }), true);
  assert.equal(isAdminUser({ role: 'admin' }), true);
  assert.equal(isAdminUser({ role: 'teacher' }), false);
  assert.equal(isAdminUser(null), false);
});
