import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import StudentDirectory from '../../src/components/StudentDirectory';
import AdminStaffPhones from '../../src/components/AdminStaffPhones';
const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
const View = q.get('view') === 'staff' ? AdminStaffPhones : StudentDirectory;
createRoot(document.getElementById('root')).render(
  <MemoryRouter><div className="min-h-dvh bg-brand-bg text-brand-text p-4"><View /></div></MemoryRouter>
);
