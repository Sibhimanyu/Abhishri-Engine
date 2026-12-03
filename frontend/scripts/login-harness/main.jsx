import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import Login from '../../src/components/Login';
// ?dark=1 for dark mode. Firebase is stubbed (see shoot.mjs), so nothing is sent anywhere.
if (new URLSearchParams(location.search).get('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')).render(<Login />);
