import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Shield } from 'lucide-react';
import PageTabs from './PageTabs';
import { useActiveInView } from '../utils/useActiveInView';
import AdminUserPermissions from './AdminUserPermissions';
import AdminAttendanceSetup from './AdminAttendanceSetup';
import AdminWhatsAppConfig from './AdminWhatsAppConfig';
import AdminArattaiConfig from './AdminArattaiConfig';
import AdminStaffNotifications from './AdminStaffNotifications';
import AdminStaffPhones from './AdminStaffPhones';
import AdminNotificationLog from './AdminNotificationLog';
import AdminTemplates from './AdminTemplates';
import AdminEntities from './AdminEntities';
import AdminAuditLog from './AdminAuditLog';
import AdminExpenseCategories from './AdminExpenseCategories';
import { visibleSections, resolveSettingsPath, findItem, firstItemPath, groupOf } from './settings/settingsNav';

const SCREENS = {
  'users-and-roles': AdminUserPermissions,
  'attendance-location': AdminAttendanceSetup,
  'expense-categories': AdminExpenseCategories,
  'smart-campus-devices': AdminEntities,
  'staff-notifications': AdminStaffNotifications,
  'staff-phone-numbers': AdminStaffPhones,
  templates: AdminTemplates,
  arattai: AdminArattaiConfig,
  whatsapp: AdminWhatsAppConfig,
  'audit-log': AdminAuditLog,
  'notification-log': AdminNotificationLog,
};

// The page card's header: the selected group's pages as pills, so switching between sibling pages
// happens inside the card. A one-page group shows that page's title instead.
function PageCardHeader({ items, activeSlug }) {
  const row = useActiveInView(activeSlug);
  if (items.length < 2) {
    const Icon = items[0].icon;
    return (
      <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-text">
        <Icon size={18} className="text-brand-primary shrink-0" /> {items[0].label}
      </h2>
    );
  }
  return (
    <nav aria-label="Settings pages" className="print:hidden">
      <div ref={row} className="flex scroll-tabs edge-fade gap-1.5 -mx-1 px-1">
        {items.map(item => {
          const active = item.slug === activeSlug;
          const Icon = item.icon;
          return (
            <Link
              key={item.slug}
              to={item.path}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-brand-primary/10 text-brand-primary'
                  : 'text-brand-text-dim hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default function SettingsAdmin() {
  const { userData } = useAuth();
  const { pathname, search } = useLocation();

  const sections = visibleSections(userData);

  if (sections.length === 0) {
    return (
      <div className="bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800 p-8 rounded-xl text-center flex flex-col items-center">
        <Shield className="text-red-500 mb-4" size={48} />
        <h3 className="text-xl font-bold text-brand-text mb-2">Access Denied</h3>
        <p className="text-brand-text-dim max-w-md">You do not have Administrator privileges to view or manage system settings.</p>
      </div>
    );
  }

  // Old /settings/<tab> links keep working: send them to the current path (query kept).
  const renamed = resolveSettingsPath(pathname);
  if (renamed && renamed !== pathname.replace(/\/+$/, '')) return <Navigate to={renamed + search} replace />;

  const item = findItem(pathname);
  const group = item ? groupOf(sections, item.slug) : null;

  // /settings itself, or a page this person can't see: open the first page they can.
  if (!group) return <Navigate to={firstItemPath(userData)} replace />;

  const Screen = SCREENS[item.slug];

  return (
    <div className="h-full flex flex-col bg-brand-bg">
      <h1 className="sr-only">Settings</h1>
      <PageTabs
        ariaLabel="Settings"
        activeId={group.id}
        tabs={sections.map(g => ({ id: g.id, label: g.label, icon: g.icon, to: g.items[0].path }))}
      />
      <section className="flex-1 overflow-y-auto p-4 md:p-8" aria-label={item.label}>
        {/* One card per page; each screen fills its body (screens don't draw their own outer card or title). */}
        <div className="bg-brand-card border border-brand-card-border rounded-2xl shadow-sm">
          <div className="px-4 sm:px-6 py-3 border-b border-brand-card-border">
            <PageCardHeader items={group.items} activeSlug={item.slug} />
          </div>
          <div key={item.slug} className="p-4 sm:p-6 animate-in fade-in duration-300">
            <Screen />
          </div>
        </div>
      </section>
    </div>
  );
}
