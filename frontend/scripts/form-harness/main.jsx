import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import StaffOnboardingForm from '../../src/components/StaffOnboardingForm';
const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')).render(
  <MemoryRouter><div className="min-h-dvh bg-brand-bg text-brand-text p-4"><StaffOnboardingForm onBack={() => {}} onSuccess={() => {}} /></div></MemoryRouter>
);
