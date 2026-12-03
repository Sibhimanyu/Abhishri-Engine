import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import StaffOnboardingForm from '../../src/components/StaffOnboardingForm';
import StaffProfile from '../../src/components/StaffProfile';
// ?screen=onboarding (default) | profile (view; the shoot script clicks Edit for the edit screen)
const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
const screen = q.get('screen') === 'profile'
  ? <StaffProfile uid="lakshmi@abhishri.in" onBack={() => {}} canEdit />
  : <StaffOnboardingForm onBack={() => {}} onSuccess={() => {}} />;
createRoot(document.getElementById('root')).render(
  <MemoryRouter><div className="min-h-dvh bg-brand-bg text-brand-text p-4 md:p-8">{screen}</div></MemoryRouter>
);
