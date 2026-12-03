// Which staff notifications a person is sent. Shared by the server (functions/src/arattai/notify.js
// listRecipients, which mirrors what notify/triggers.js sends) and Settings > Staff phone numbers,
// so the screen never disagrees with what goes out.
//
// The rule, as triggers.js and recipientsFor apply it:
//   - Menu and report approvals, access requests and Tamil birthdays go to the admins: to the
//     Arattai group when one is set (then no admin gets them personally), else to each admin.
//   - The teacher who asked for an approval gets the outcome as a direct message, so anyone
//     can get "Replies to their requests".
//   - The one switch is "Send staff notifications" (configs/arattai_notify.enabled). Off sends nothing
//     (the sign-in code is separate and always goes out, so it isn't listed).
// Staff marked as left are not listed at all (listRecipients).

export const ADMIN_NOTIFICATIONS = [
  { id: 'menuApprovals', label: 'Menu approvals' },
  { id: 'reportApprovals', label: 'Report approvals' },
  { id: 'accessRequests', label: 'Access requests' },
  { id: 'birthdays', label: 'Birthdays' },
];
export const OWN_NOTIFICATIONS = [{ id: 'ownApprovals', label: 'Replies to their requests' }];

/** An allowed_users record that makes someone an admin. */
export const isAdminUser = (data) => !!data && (data.isAdmin === true || data.role === 'admin');

/**
 * What one person is sent: [{ id, label, via: 'direct' | 'group' }], 'group' meaning it goes to
 * the admins' Arattai group rather than to them. Empty while notifications are switched off.
 */
export function notificationsFor({ isAdmin = false, groupId = '', enabled = true } = {}) {
  if (!enabled) return [];
  const admin = isAdmin ? ADMIN_NOTIFICATIONS.map((n) => ({ ...n, via: groupId ? 'group' : 'direct' })) : [];
  return [...admin, ...OWN_NOTIFICATIONS.map((n) => ({ ...n, via: 'direct' }))];
}
