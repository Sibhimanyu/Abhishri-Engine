// Is the staff-notification master switch off, and what did that hold back?
// The server (functions/src/notify/dispatch.js) logs each message it didn't send because
// the switch was off as results.arattai.status === 'off'.

export const OFF_REASON = 'Not sent: staff notifications are switched off';

/** configs/arattai_notify data (or undefined if the document doesn't exist): off unless enabled is true. */
export const isNotifyOff = (data) => data?.enabled !== true;

const when = (n) => (n?.at?.toDate ? n.at.toDate() : null);

/** { count, since }: how many log entries were held back (switch off), and the oldest one's date. */
export function heldBack(entries) {
  const held = (entries || []).filter((n) => n?.results?.arattai?.status === 'off');
  const dates = held.map(when).filter(Boolean);
  const since = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
  return { count: held.length, since };
}
