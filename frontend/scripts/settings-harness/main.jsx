import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import SettingsAdmin from '../../src/components/SettingsAdmin';

// Settings shell as App.jsx wraps it. Start URL and theme come from ?path= and ?dark=1.
const q = new URLSearchParams(location.search);
if (q.get('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')).render(
  <MemoryRouter initialEntries={[q.get('path') || '/settings']}>
    <div className="flex h-dvh w-full overflow-hidden text-brand-text bg-brand-bg font-sans">
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="h-14 shrink-0 border-b border-brand-card-border bg-brand-sidebar px-4 flex items-center font-bold">Top bar</header>
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col relative"><SettingsAdmin /></div>
      </main>
    </div>
  </MemoryRouter>
);
