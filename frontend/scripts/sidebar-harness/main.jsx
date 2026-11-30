import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { LayoutDashboard, Users, Briefcase, ClipboardCheck, Cpu, MessageSquare, CreditCard, Landmark, BarChart3, CalendarDays, ChefHat, Settings } from 'lucide-react';
import '../../src/index.css';
import DesktopSidebar from '../../src/components/DesktopSidebar';

// Same shell wrapper as App.jsx, with an admin's full nav.
const navItems = [
  ['dashboard', 'Dashboard', LayoutDashboard], ['students', 'Students', Users], ['staff', 'Staff Directory', Briefcase],
  ['attendance', 'Attendance', ClipboardCheck], ['smart-campus', 'Smart Campus', Cpu], ['whatsapp', 'Communications', MessageSquare],
  ['fee-collection', 'Fee Collection', CreditCard], ['accounting', 'Accounting', Landmark], ['reports', 'Reports', BarChart3],
  ['calendar', 'School Calendar', CalendarDays], ['menu-report', 'Menu & Report', ChefHat], ['settings', 'Settings', Settings],
].map(([id, label, icon]) => ({ id, label, icon }));

createRoot(document.getElementById('root')).render(
  <MemoryRouter>
    <div className="flex h-dvh w-full overflow-hidden text-brand-text bg-brand-bg font-sans">
      <DesktopSidebar navItems={navItems} activeTab="accounting" onReport={() => {}} onSignOut={() => {}} />
      <main className="flex-1" />
    </div>
  </MemoryRouter>
);
