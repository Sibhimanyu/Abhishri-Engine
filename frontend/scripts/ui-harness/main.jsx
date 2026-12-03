// Every shared building block (src/ui) on one page, for screenshots. ?dark=1 dark mode,
// ?modal=form|long opens a Modal over the page. Run: node scripts/ui-harness/shoot.mjs <outDir>
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../../src/index.css';
import DialogHost from '../../src/ui/DialogHost';
import Gallery from './Gallery';
if (new URLSearchParams(location.search).get('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')).render(<MemoryRouter><Gallery /><DialogHost /></MemoryRouter>);
