import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { appUpdate } from '../utils/appUpdate';

/** On each screen change, picks up a newer release if one is live (see utils/appUpdate.js). */
export default function AppUpdater() {
  const { pathname } = useLocation();
  useEffect(() => {
    let current = true;
    appUpdate.onNavigate().then((newer) => { if (newer && current) window.location.reload(); });
    return () => { current = false; };
  }, [pathname]);
  return null;
}
