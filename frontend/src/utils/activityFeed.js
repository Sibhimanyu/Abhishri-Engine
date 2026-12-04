import { changeTitle, readable } from './activityTitles';

// Settings > Activity log: audit_logs (changes, `timestamp`) and notification_log (messages,
// `at`) merged into one feed. Pure: no Firebase, no React.
//
// Each source is read newest first in pages with its own cursor, so the merged feed is only
// in the right order down to the point both sources have been read to: `frontier` (the oldest
// time loaded from any source that has more). Rows older than that might still be preceded by
// an unread row from that source, so they wait until it is read further.

export const PAGE = 25;
export const READ_AHEAD_CAP = 300; // most rows read per source while a filter looks for matches
export const SOURCES = ['audit', 'notify'];

const ms = (t) => (t?.toMillis ? t.toMillis() : t?.toDate ? t.toDate().getTime() : t ? new Date(t).getTime() : 0);
const lower = (v) => String(v ?? '').toLowerCase();

export { readable };
export const MESSAGE_AREAS = [
  { value: 'src:staff', label: 'Messages: staff notifications' },
  { value: 'src:code', label: 'Messages: sign-in codes' },
  { value: 'src:inbox', label: 'Messages: inbox & broadcasts' },
  { value: 'src:whatsapp', label: 'Messages: WhatsApp' },
];
const SOURCE_LABEL = { 'staff notification': 'Staff notification', 'sign-in code': 'Sign-in code', 'inbox reply': 'Inbox reply', broadcast: 'Broadcast', whatsapp: 'Message' };
const CHANNEL_LABEL = { arattai: 'Arattai', whatsapp: 'WhatsApp' };
const areaOfSource = (source) => (source === 'staff notification' ? 'src:staff' : source === 'sign-in code' ? 'src:code'
  : source === 'whatsapp' ? 'src:whatsapp' : 'src:inbox');

const searchable = (...parts) => parts.flat().filter((p) => p != null && p !== '').map((p) => (typeof p === 'object' ? JSON.stringify(p) : String(p))).join(' ').toLowerCase();

/** An audit_logs document as a feed row. */
export function fromAudit(id, d) {
  const target = d.targetName || d.targetId || '';
  return {
    id: `a_${id}`, kind: 'change', at: ms(d.timestamp), status: null,
    title: changeTitle(d.action, { module: d.module, targetName: d.targetName }), who: d.performedByName || d.performedBy || 'unknown', target,
    area: `mod:${d.module || ''}`, areaLabel: d.module || '', badges: ['Change', ...(d.module ? [readable(d.module)] : [])],
    fields: [['Module', d.module && readable(d.module)], ['Target', target], ['Performed by', d.performedBy]].filter(([, v]) => v),
    json: d.details && Object.keys(d.details).length ? d.details : null,
    search: searchable(d.action, changeTitle(d.action, { module: d.module, targetName: d.targetName }), d.module, d.targetName, d.targetId, d.performedBy, d.performedByName, d.details),
  };
}

/** A notification_log document as a feed row. Old entries (no channel/source) are Arattai staff notifications. */
export function fromNotification(id, d) {
  const channel = d.channel || 'arattai';
  const source = d.source || 'staff notification';
  const result = d.results?.[channel] || {};
  const failed = (result.failed || []).map((f) => `${f.to}: ${f.error}`);
  const who = d.performedBy || 'System';
  return {
    id: `n_${id}`, kind: 'message', at: ms(d.at), status: result.status || 'off', mode: result.mode,
    title: d.title || d.kind || source, who, target: d.name ? `${d.name} (${d.audience})` : (d.audience || ''),
    area: areaOfSource(source), areaLabel: SOURCE_LABEL[source] || source,
    badges: ['Message', CHANNEL_LABEL[channel] || channel, SOURCE_LABEL[source] || source],
    fields: [['Channel', CHANNEL_LABEL[channel] || channel], ['Source', SOURCE_LABEL[source] || source], ['To', d.audience], ['Text', d.text],
      ['Reason', result.reason], ['Error', result.error], ['Failed', failed.join('\n')],
      ['No phone', (result.skipped || []).join(', ')]].filter(([, v]) => v),
    json: null,
    search: searchable(d.title, d.kind, d.audience, d.name, d.text, source, channel),
  };
}

export const emptySources = () => ({
  audit: { items: [], cursor: null, done: false },
  notify: { items: [], cursor: null, done: false },
});

/** The state after a page was read: `rows` newest first, `cursor` to continue after, `size` the page asked for. */
export function addPage(state, source, rows, cursor, size = PAGE) {
  const s = state[source];
  return { ...state, [source]: { items: [...s.items, ...rows], cursor: cursor ?? s.cursor, done: rows.length < size } };
}

/** Marks a source as unreadable (permission, network): it adds nothing and is not waited for. */
export const failSource = (state, source) => ({ ...state, [source]: { ...state[source], done: true, failed: true } });

const enabled = (filters) => ({ audit: filters.kind !== 'messages', notify: filters.kind !== 'changes' });

/** The oldest time loaded from any source that has more to read; -Infinity when nothing is waiting. */
export function frontier(state, filters) {
  const on = enabled(filters);
  let f = -Infinity;
  for (const k of SOURCES) {
    const s = state[k];
    if (!on[k] || s.done) continue;
    f = Math.max(f, s.items.length ? s.items[s.items.length - 1].at : Infinity);
  }
  return f;
}

/** Rows in the right order, all sources together, down to the frontier. */
export function mergedRows(state, filters) {
  const on = enabled(filters);
  const f = frontier(state, filters);
  return SOURCES.flatMap((k) => (on[k] ? state[k].items : []))
    .filter((r) => r.at >= f)
    .sort((a, b) => b.at - a.at);
}

const inRange = (r, { from, to }) => (!from || r.at >= from) && (!to || r.at <= to);

/** Does a row pass the filters (kind and date are handled by the query and by mergedRows)? */
export function matches(row, f) {
  if (f.kind === 'changes' && row.kind !== 'change') return false;
  if (f.kind === 'messages' && row.kind !== 'message') return false;
  if (f.area && f.area !== 'all') {
    if (f.area.startsWith('mod:') ? row.area !== f.area : row.area !== f.area) return false;
  }
  if (f.person && !lower(row.who).includes(lower(f.person.trim()))) return false;
  if (f.search && !row.search.includes(lower(f.search.trim()))) return false;
  return inRange(row, f);
}

export const visibleRows = (state, filters) => mergedRows(state, filters).filter((r) => matches(r, filters));

/**
 * What to read next: the source to fetch a page from, or null when nothing more is needed.
 * `want` rows are wanted on screen; with a filter active a source is read ahead until there are
 * enough matches, up to READ_AHEAD_CAP rows per source. `loadMore` is true after "Load more".
 */
export function nextFetch(state, filters, { want = PAGE, loadMore = false } = {}) {
  const on = enabled(filters);
  const open = SOURCES.filter((k) => on[k] && !state[k].done && !(state[k].items.length >= READ_AHEAD_CAP && !loadMore));
  if (open.length === 0) return null;
  // Nothing read yet from a source: read it.
  const fresh = open.find((k) => state[k].items.length === 0 && !state[k].cursor);
  if (fresh) return fresh;
  if (!loadMore && visibleRows(state, filters).length >= want) return null;
  // The source whose last row is newest holds the frontier back.
  return open.reduce((a, b) => (state[a].items[state[a].items.length - 1].at >= state[b].items[state[b].items.length - 1].at ? a : b));
}

/** True when the feed could show more by reading further (for the Load more button). */
export const hasMore = (state, filters) => {
  const on = enabled(filters);
  return SOURCES.some((k) => on[k] && !state[k].done);
};

/** People seen in the loaded rows, for the Person filter's suggestions. */
export function peopleSeen(state) {
  return [...new Set(SOURCES.flatMap((k) => state[k].items.map((r) => r.who)))].sort((a, b) => a.localeCompare(b));
}

/** Modules seen in the loaded change rows. */
export function modulesSeen(state) {
  return [...new Set(state.audit.items.map((r) => r.areaLabel).filter(Boolean))].sort();
}

/** Date range choice -> { from, to } in ms (either may be absent). `now` for tests. */
export function rangeBounds(range, customFrom, customTo, now = Date.now()) {
  const day = 86400000;
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  if (range === 'today') return { from: startOfToday.getTime() };
  if (range === '7d') return { from: startOfToday.getTime() - 6 * day };
  if (range === '30d') return { from: startOfToday.getTime() - 29 * day };
  if (range === 'custom') {
    const from = customFrom ? new Date(`${customFrom}T00:00:00`).getTime() : undefined;
    const to = customTo ? new Date(`${customTo}T23:59:59.999`).getTime() : undefined;
    return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  }
  return {};
}
