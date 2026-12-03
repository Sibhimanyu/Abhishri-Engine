// What the signed-in person may do in the web app. The same rule as the server's
// functions/src/shared/access.js resolveAccess().can and firestore.rules' permFor():
//   admin (isAdmin or role 'admin')  -> everything
//   otherwise a direct grant on the allowed_users record OR the role's permission_groups
//   document. A role with no group document gets nothing beyond its direct grants; there
//   are no built-in defaults (docs/adr/0004-permissions-single-source.md).
// Screens ask `access(userData)` instead of reading userData.permissions themselves.
import { feeAccess } from './feeAccess';

// Messaging channel id -> its permission module (see messagingChannels.js CHANNELS).
const CHANNEL_MODULES = { whatsapp: 'whatsapp_sender', arattai: 'arattai_sender' };

const isAdminRecord = (record) => record?.isAdmin === true || record?.role === 'admin';

/**
 * The permissions stored on userData by AuthContext: `true` for an admin, otherwise the
 * group's permissions with the record's own direct grants added (a grant only ever adds).
 * `groupPerms` is permission_groups/{role}.permissions, or null when the document is missing.
 */
export function resolvePermissions(record, groupPerms) {
  if (isAdminRecord(record)) return true;
  const merged = {};
  for (const source of [groupPerms, record?.permissions]) {
    if (!source || typeof source !== 'object') continue;
    for (const [module, actions] of Object.entries(source)) {
      if (!actions || typeof actions !== 'object') continue;
      merged[module] = { ...merged[module] };
      for (const [action, value] of Object.entries(actions)) {
        if (value === true || merged[module][action] !== true) merged[module][action] = value === true;
      }
    }
  }
  return merged;
}

/** { isAdmin, can(module, action), canAny(module, ...actions), fees, channel(id) } */
export function access(userData) {
  const perms = userData?.permissions;
  const isAdmin = isAdminRecord(userData) || perms === true;
  const can = (module, action) => isAdmin || perms?.[module]?.[action] === true;
  const canAny = (module, ...actions) => actions.some(action => can(module, action));
  const channel = (id) => {
    const module = CHANNEL_MODULES[id];
    if (!module) return { any: false, access: false, broadcast: false, manage: false };
    const [a, b, m] = ['access', 'broadcast', 'manage'].map(action => can(module, action));
    return { any: a || b || m, access: a, broadcast: b, manage: m };
  };
  return {
    isAdmin,
    can,
    canAny,
    fees: feeAccess(isAdmin ? true : perms?.fees_accounting, isAdmin),
    channel,
  };
}
