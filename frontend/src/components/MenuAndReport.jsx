import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAdminUser, usePendingApprovals } from './poster/approval';
import { CenteredSpinner } from './Spinner';
import { ChefHat, NotebookPen } from 'lucide-react';
import Segmented from '../ui/Segmented';

const WeeklyMenu = lazy(() => import('./WeeklyMenu'));
const DailyReport = lazy(() => import('./DailyReport'));

/**
 * The weekly menu and the daily report under one sidebar entry: both are posters staff
 * make for parents, with the same save / approve / export flow. ?tab=report opens the
 * report; the old /weekly-menu and /daily-report links redirect here.
 */
export default function MenuAndReport() {
  const { userData } = useAuth();
  const isAdmin = isAdminUser(userData);
  const pending = usePendingApprovals(isAdmin);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'report' ? 'report' : 'menu';

  const tabs = [
    { key: 'menu', label: 'Weekly Menu', icon: ChefHat, count: pending.menus },
    { key: 'report', label: 'Daily Report', icon: NotebookPen, count: pending.reports },
  ];

  return (
    <div className="space-y-6">
      <Segmented
        ariaLabel="Menu or report"
        value={tab}
        onChange={(key) => setParams(key === 'menu' ? {} : { tab: key }, { replace: true })}
        options={tabs.map(({ key, label, icon, count }) => ({ value: key, label, icon, badge: count, badgeTitle: `${count} waiting for approval` }))}
      />

      <Suspense fallback={<CenteredSpinner />}>
        {tab === 'menu' ? <WeeklyMenu /> : <DailyReport />}
      </Suspense>
    </div>
  );
}
