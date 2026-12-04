// A plain sentence for each audit_logs action (the codes logAudit writes, plus the three the
// functions write: payments.js, attendance.js, portal.js). Pure. An action not listed here
// reads as sentence case ("Some new thing happened"), never as a code.

const T = {
  // Fees and money
  PAYMENT_LOGGED: 'Recorded a fee payment',
  TRANSACTION_CORRECTED: 'Corrected a fee transaction',
  TRANSACTION_DELETED: 'Deleted a fee transaction',
  TRANSACTION_VOIDED: 'Voided a fee transaction',
  VOID_RECORD_REMOVED: 'Removed a voided record',
  DISCOUNT_GRANTED: 'Gave a fee discount',
  FEE_PLAN_CREATED: 'Added a fee plan',
  FEE_PLAN_UPDATED: 'Updated a fee plan',
  FEE_PLAN_DELETED: 'Deleted a fee plan',
  WALLET_FUNDED: 'Added money to a wallet',
  WALLET_DEBITED: 'Took money from a wallet',
  WALLET_TRANSACTION_UNDONE: 'Undid a wallet transaction',
  EXPENSE_LOGGED: 'Added an expense',
  EXPENSE_EDITED: 'Edited an expense',
  EXPENSE_DELETED: 'Deleted an expense',
  EXPENSE_CATEGORY_ADD: 'Added an expense category',
  EXPENSE_CATEGORY_HIDE: 'Hid an expense category',
  EXPENSE_CATEGORY_UNHIDE: 'Showed an expense category again',
  // Students
  STUDENT_CREATED: 'Added a student',
  STUDENT_UPDATED: 'Updated a student',
  STUDENT_DISCONTINUED: 'Marked a student as discontinued',
  STUDENT_REENROLLED: 'Re-enrolled a student',
  STUDENT_REMARK_ADDED: 'Added a remark on a student',
  STUDENT_REMARK_UPDATED: 'Updated a remark on a student',
  STUDENT_REMARK_DELETED: 'Deleted a remark on a student',
  PARENT_PORTAL_ALLOWED: 'Let a parent into the Abhishri Academy mini app',
  PARENT_PORTAL_REMOVED: 'Removed a parent from the Abhishri Academy mini app',
  // Staff and access
  STAFF_ONBOARDED: 'Added a staff member',
  STAFF_UPDATED: 'Updated a staff member',
  STAFF_MARKED_LEFT: 'Marked a staff member as left',
  STAFF_RETURNED: 'Brought a staff member back',
  STAFF_DELETED: 'Deleted a staff member',
  SELF_MARK_STAFF_ATTENDANCE: 'Marked their own attendance',
  USER_ACCESS_UPDATED: (target) => `Changed ${target ? `${target}'s` : "someone's"} access`,
  // School calendar, daily reports, weekly menus
  CALENDAR_DAY_SET: 'Set a calendar day',
  CALENDAR_DAY_UPDATED: 'Updated a calendar day',
  CALENDAR_DAY_CLEARED: 'Cleared a calendar day',
  DAILY_REPORT_CREATED: 'Created a daily report',
  DAILY_REPORT_UPDATED: 'Updated a daily report',
  DAILY_REPORT_DELETED: 'Deleted a daily report',
  DAILY_REPORT_EXPORTED: 'Exported a daily report',
  DAILY_REPORT_SENT_FOR_APPROVAL: 'Sent a daily report for approval',
  DAILY_REPORT_APPROVED: 'Approved a daily report',
  DAILY_REPORT_SENT_BACK: 'Sent a daily report back for changes',
  DAILY_REPORT_CLASSES_UPDATED: 'Changed the daily report classes',
  WEEKLY_MENU_CREATED: 'Created a weekly menu',
  WEEKLY_MENU_UPDATED: 'Updated a weekly menu',
  WEEKLY_MENU_DELETED: 'Deleted a weekly menu',
  WEEKLY_MENU_EXPORTED: 'Exported a weekly menu',
  WEEKLY_MENU_SENT_FOR_APPROVAL: 'Sent a weekly menu for approval',
  WEEKLY_MENU_APPROVED: 'Approved a weekly menu',
  WEEKLY_MENU_SENT_BACK: 'Sent a weekly menu back for changes',
  // Devices
  ENTITIES_HIDDEN: 'Hid smart campus devices',
  ENTITIES_UNHIDDEN: 'Showed smart campus devices again',
  // Messaging contact lists (the prefix is the channel)
  ARATTAI_LIST_DELETED: 'Deleted an Arattai contact list',
  ARATTAI_CONTACT_REMOVED: 'Removed an Arattai contact',
  ARATTAI_CONTACTS_IMPORTED: 'Imported Arattai contacts',
  WHATSAPP_LIST_DELETED: 'Deleted a WhatsApp contact list',
  WHATSAPP_CONTACT_REMOVED: 'Removed a WhatsApp contact',
  WHATSAPP_CONTACTS_IMPORTED: 'Imported WhatsApp contacts',
  // Plain verbs, in case an entry only has these
  CREATE: 'Added an entry',
  UPDATE: 'Updated an entry',
  DELETE: 'Deleted an entry',
};

// Plain verbs get their noun from the module when there is one.
const MODULE_NOUN = {
  fees_accounting: 'a fee or expense entry', Fees: 'a fee entry', school_calendar: 'a calendar entry', staff_directory: 'a staff record',
  student_directory: 'a student record', smart_campus: 'a smart campus device', settings: 'a setting',
};
const VERB = { CREATE: 'Added', UPDATE: 'Updated', DELETE: 'Deleted' };

/** "SOME_NEW_THING" -> "Some new thing". */
export function readable(action) {
  const t = String(action || '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : 'Changed something';
}

/** The sentence for one change. `module` and `targetName` sharpen the wording where they help. */
export function changeTitle(action, { module, targetName } = {}) {
  const key = String(action || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (VERB[key] && MODULE_NOUN[module]) return `${VERB[key]} ${MODULE_NOUN[module]}`;
  const t = T[key];
  if (typeof t === 'function') return t(targetName);
  return t || readable(action);
}
