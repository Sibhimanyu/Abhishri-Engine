import { Users, School, MessageSquareText, Plug, History, ShieldCheck, MapPin, Tags, LayoutGrid, BellRing, FileText, MessagesSquare, MessageCircle, ScrollText, Phone, Send } from 'lucide-react';

// The one place that says what Settings contains: groups (the top tab row), items (the second
// row), URLs and who may see them.
// The layout renders from this; routes and links resolve through it. Pure and UI-free apart from icons.

const BASE = '/settings';

const isMaster = (u) => Boolean(u?.isAdmin);
const canManageStaff = (u) => u?.permissions?.staff_directory?.manage === true || u?.permissions?.staff_directory === true;
const masterOnly = isMaster;
const masterOrStaffManager = (u) => isMaster(u) || canManageStaff(u);

// `slug` is the URL segment after /settings/. `legacy` lists older segments that still redirect here.
export const SETTINGS_GROUPS = [
  { id: 'people', icon: Users, label: 'People & access', items: [
    { slug: 'users-and-roles', legacy: ['users'], label: 'Users & roles', icon: ShieldCheck, visible: masterOrStaffManager },
  ] },
  { id: 'school', icon: School, label: 'School', items: [
    { slug: 'attendance-location', legacy: ['attendance'], label: 'Attendance location', icon: MapPin, visible: masterOnly },
    { slug: 'expense-categories', legacy: [], label: 'Expense categories', icon: Tags, visible: masterOnly },
    { slug: 'smart-campus-devices', legacy: ['entities'], label: 'Smart campus devices', icon: LayoutGrid, visible: masterOnly },
  ] },
  { id: 'messages', icon: MessageSquareText, label: 'Messages', items: [
    { slug: 'staff-notifications', legacy: [], label: 'Staff notifications', icon: BellRing, visible: masterOnly },
    { slug: 'staff-phone-numbers', legacy: [], label: 'Staff phone numbers', icon: Phone, visible: masterOnly },
    // Templates own their sub-routes (/new, /edit/<id>, /staff/<event>) under this slug.
    { slug: 'templates', legacy: [], label: 'Message templates', icon: FileText, visible: masterOnly },
  ] },
  { id: 'connections', icon: Plug, label: 'Connections', items: [
    { slug: 'arattai', legacy: [], label: 'Arattai', icon: MessagesSquare, visible: masterOnly },
    { slug: 'whatsapp', legacy: [], label: 'WhatsApp', icon: MessageCircle, visible: masterOnly },
  ] },
  { id: 'activity', icon: History, label: 'Activity', items: [
    { slug: 'audit-log', legacy: ['audit'], label: 'Audit log', icon: ScrollText, visible: masterOnly },
    { slug: 'notification-log', legacy: [], label: 'Notification log', icon: Send, visible: masterOnly },
  ] },
].map(g => ({ ...g, items: g.items.map(i => ({ ...i, path: `${BASE}/${i.slug}` })) }));

const ALL_ITEMS = SETTINGS_GROUPS.flatMap(g => g.items);

const segmentsOf = (pathname) => pathname.split('/').filter(Boolean).slice(1); // after "settings"

/** Groups with only the items this person may see; empty groups dropped. */
export function visibleSections(userData) {
  return SETTINGS_GROUPS
    .map(g => ({ ...g, items: g.items.filter(i => i.visible(userData)) }))
    .filter(g => g.items.length > 0);
}

/** Old tab URL -> its current URL (trailing path kept). Null when nothing needs renaming/doesn't exist. */
export function resolveSettingsPath(pathname) {
  const [first, ...rest] = segmentsOf(pathname);
  if (!first) return null;
  const item = ALL_ITEMS.find(i => i.slug === first || i.legacy.includes(first));
  if (!item) return null;
  return [BASE, item.slug, ...rest].join('/');
}

/** The item a current URL belongs to (sub-routes included), or null at /settings. */
export function findItem(pathname) {
  const [first] = segmentsOf(pathname);
  return ALL_ITEMS.find(i => i.slug === first) || null;
}

/** The visible group an item belongs to (for the active top tab), or null. */
export function groupOf(sections, slug) {
  return sections.find(g => g.items.some(i => i.slug === slug)) || null;
}

/** Where /settings lands. */
export function firstItemPath(userData) {
  return visibleSections(userData)[0]?.items[0]?.path ?? null;
}
