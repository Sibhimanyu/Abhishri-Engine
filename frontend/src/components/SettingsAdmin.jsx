import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Shield, ChevronLeft, ChevronRight } from 'lucide-react';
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
import { visibleSections, resolveSettingsPath, findItem, firstItemPath } from './settings/settingsNav';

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

const DESKTOP = '(min-width: 768px)';
function useIsDesktop() {
  const [yes, setYes] = useState(() => window.matchMedia(DESKTOP).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const on = () => setYes(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return yes;
}

function SettingsMenu({ sections, activePath, wide }) {
  return (
    <nav aria-label="Settings" className={`space-y-6 ${wide ? '' : 'max-w-xl'}`}>
      {sections.map(group => (
        <div key={group.id}>
          <h2 className="px-3 mb-1.5 text-xs font-bold uppercase tracking-wider text-brand-text-dim">{group.label}</h2>
          <ul className="space-y-0.5">
            {group.items.map(item => {
              const active = activePath === item.path;
              const Icon = item.icon;
              return (
                <li key={item.slug}>
                  <Link
                    to={item.path}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-brand-primary/10 text-brand-primary'
                        : 'text-brand-text-dim hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <Icon size={16} className="shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {!wide && <ChevronRight size={16} className="shrink-0 opacity-50" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default function SettingsAdmin() {
  const { userData } = useAuth();
  const { pathname, search } = useLocation();
  const isDesktop = useIsDesktop();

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
  const visibleItem = item ? sections.flatMap(g => g.items).find(i => i.slug === item.slug) ?? null : null;

  // /settings itself (or something unknown or not allowed): desktop lands on the first page, phone shows the list.
  if (!visibleItem && isDesktop) return <Navigate to={firstItemPath(userData)} replace />;

  const Screen = visibleItem ? SCREENS[visibleItem.slug] : null;

  return (
    <div className="md:flex md:gap-8 md:items-start">
      {/* Menu: always on desktop (sticky), on phones only as the landing list */}
      <aside className={`${visibleItem ? 'hidden md:block' : ''} md:w-60 md:shrink-0 md:sticky md:top-0 md:max-h-[calc(100dvh-6rem)] md:overflow-y-auto md:border-r md:border-brand-card-border md:pr-4`}>
        <h1 className="md:sr-only text-xl font-bold text-brand-text mb-4">Settings</h1>
        <SettingsMenu sections={sections} activePath={visibleItem?.path} wide={isDesktop} />
      </aside>

      {visibleItem && (
        <section className="flex-1 min-w-0 animate-in fade-in duration-300" aria-label={visibleItem.label}>
          <Link to="/settings" className="md:hidden inline-flex items-center gap-1 mb-4 -ml-1 text-sm font-medium text-brand-primary" aria-label="Back to Settings">
            <ChevronLeft size={18} /> Settings
          </Link>
          <Screen />
        </section>
      )}
    </div>
  );
}
