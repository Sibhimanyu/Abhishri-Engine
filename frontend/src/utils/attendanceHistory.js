import { parseISODate, isEnrolledOn } from './reportUtils';

/**
 * One person's attendance over a set of days.
 *
 * `days` is { 'YYYY-MM-DD': { [entityId]: { status, note } } }.
 * Students only count on days they were enrolled (after an exit, or between an exit and a
 * return, marks are ignored); pass { staff: true } for people with no enrolment.
 *
 * Returns { present, absent, late, total, marked } where `marked` is every absent or late
 * day, newest first, as { date, status, note } (note is '' for marks saved without one).
 */
export function summarize(days, entity, { staff = false } = {}) {
  const r = { present: 0, absent: 0, late: 0, total: 0, marked: [] };
  Object.keys(days).sort().reverse().forEach(dk => {
    const rec = days[dk]?.[entity.id];
    const status = rec?.status;
    if (!status) return;
    if (!staff && !isEnrolledOn(entity, parseISODate(dk))) return;
    r.total++;
    if (status === 'present') r.present++;
    else if (status === 'absent') r.absent++;
    else if (status === 'late') r.late++;
    else return;
    if (status !== 'present') r.marked.push({ date: dk, status, note: rec.note || '' });
  });
  return r;
}
