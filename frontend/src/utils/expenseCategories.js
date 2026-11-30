// Expense categories. Admins keep the list in configs/expense_categories
// ({ list: [{ name, hidden? }] }); the defaults below stand in until they add or hide one.
// A category is only ever added or hidden, never renamed or removed: expenses store the
// name, so renaming would orphan old records. Hidden ones leave the pickers but stay in
// reports, which also pick up any name found on existing records.

export const MAX_CATEGORY_LENGTH = 40;

// The union of the lists that used to be hard-coded (the Log Expense form, the reports and
// the staff wallet). "Transport/Travel" was the wallet's spelling of "Transport": it stays so
// old records keep a name in reports, but is hidden so pickers show one transport entry.
export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Office Supplies' },
  { name: 'Maintenance' },
  { name: 'Utility Bills' },
  { name: 'Transport' },
  { name: 'Meals/Entertainment' },
  { name: 'Refreshments' },
  { name: 'Miscellaneous' },
  { name: 'Transport/Travel', hidden: true },
];

const clean = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');
const key = (name) => clean(name).toLowerCase();

function storedEntries(doc) {
  const out = [];
  (Array.isArray(doc?.list) ? doc.list : []).forEach(item => {
    const name = clean(item?.name);
    if (name) out.push(item.hidden ? { name, hidden: true } : { name });
  });
  return out;
}

/** Defaults overlaid with what's saved; the first spelling of a name (ignoring case) wins. */
function merged(doc) {
  const byKey = new Map();
  DEFAULT_EXPENSE_CATEGORIES.forEach(c => byKey.set(key(c.name), { ...c }));
  storedEntries(doc).forEach(c => {
    const k = key(c.name);
    const prev = byKey.get(k);
    byKey.set(k, { name: prev ? prev.name : c.name, ...(c.hidden ? { hidden: true } : {}) });
  });
  return Array.from(byKey.values());
}

/**
 * What the app shows for a saved doc (or undefined). `pickable`: names for pickers, in order.
 * `all`: every name including hidden ones and those only found on old records (`used`),
 * for report filters and breakdowns.
 */
export function resolveCategories(doc, used = []) {
  const list = merged(doc);
  const pickable = list.filter(c => !c.hidden).map(c => c.name);
  const seen = new Set(list.map(c => key(c.name)));
  const all = list.map(c => c.name);
  used.forEach(u => {
    const name = clean(u);
    if (name && !seen.has(key(name))) { seen.add(key(name)); all.push(name); }
  });
  return { pickable, all };
}

/** The doc with `name` added, or `{ error }` to show the person. */
export function addCategory(doc, name) {
  const next = clean(name);
  if (!next) return { error: 'Enter a category name.' };
  if (next.length > MAX_CATEGORY_LENGTH) return { error: `Keep it to ${MAX_CATEGORY_LENGTH} characters or fewer.` };
  const existing = merged(doc).find(c => key(c.name) === key(next));
  if (existing) {
    return { error: existing.hidden
      ? `"${existing.name}" already exists but is hidden. Unhide it instead.`
      : `"${existing.name}" already exists.` };
  }
  return { doc: { list: [...storedEntries(doc), { name: next }] } };
}

/** The doc with a category hidden from (or restored to) the pickers. Never mutates `doc`. */
export function setCategoryHidden(doc, name, hidden) {
  const k = key(name);
  const list = storedEntries(doc);
  const at = list.findIndex(c => key(c.name) === k);
  if (at >= 0) {
    list[at] = hidden ? { name: list[at].name, hidden: true } : { name: list[at].name };
  } else {
    const base = merged(doc).find(c => key(c.name) === k);
    list.push(hidden ? { name: base ? base.name : clean(name), hidden: true } : { name: base ? base.name : clean(name) });
  }
  return { list };
}

/** Pickable names plus an expense's own category, so editing one whose category is hidden keeps it. */
export function withCurrent(pickable, current) {
  const c = clean(current);
  return c && !pickable.some(n => key(n) === key(c)) ? [...pickable, c] : pickable;
}
