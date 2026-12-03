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

const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
const SCREENS = { attendance: Attendance, 'fee-plans': FeesPlans, calendar: SchoolCalendar, menu: MenuAndReport, settings: SettingsAdmin };
const Screen = SCREENS[q.get('screen')] || Attendance;
createRoot(document.getElementById('root')).render(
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
