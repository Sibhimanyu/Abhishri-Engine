// Real screens moved onto the building blocks, with stubbed sign-in and data (see screens.mjs).
// ?screen=<name>&dark=1
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import DialogHost from '../../src/ui/DialogHost';
import Attendance from '../../src/components/Attendance';
import FeesPlans from '../../src/components/FeesPlans';
import SchoolCalendar from '../../src/components/SchoolCalendar';
import MenuAndReport from '../../src/components/MenuAndReport';
import SettingsAdmin from '../../src/components/SettingsAdmin';
import StudentLedgerView from '../../src/components/StudentLedgerView';
import FeesStaffWallets from '../../src/components/FeesStaffWallets';
import StaffProfile from '../../src/components/StaffProfile';
import StaffOnboardingForm from '../../src/components/StaffOnboardingForm';
import Login from '../../src/components/Login';

const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
const SCREENS = {
  attendance: Attendance, 'fee-plans': FeesPlans, calendar: SchoolCalendar, menu: MenuAndReport, settings: SettingsAdmin,
  ledger: () => <StudentLedgerView studentId="stu_harness_01" wing="preschool" onBack={() => {}} />,
  wallets: FeesStaffWallets,
  'staff-profile': () => <StaffProfile uid="st1" defaultName="Lakshmi Ramesh" canEdit onBack={() => {}} />,
  onboarding: () => <StaffOnboardingForm onBack={() => {}} onSuccess={() => {}} />,
};
const Screen = SCREENS[q.get('screen')] || Attendance;
// The sign-in page is a whole page of its own, outside the app shell.
const root = createRoot(document.getElementById('root'));
if (q.get('screen') === 'login') root.render(<Login />);
else root.render(
  <MemoryRouter initialEntries={[q.get('path') || '/']}>
    <div className="flex h-dvh w-full overflow-hidden text-brand-text bg-brand-bg">
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="h-14 shrink-0 border-b border-brand-card-border bg-brand-sidebar px-4 flex items-center font-bold">Top bar</header>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 flex flex-col">{q.get('screen') === 'settings' ? <div className="-m-4 md:-m-8 flex-1 flex flex-col"><Screen /></div> : <Screen />}</div>
      </main>
    </div>
    <DialogHost />
  </MemoryRouter>
);
