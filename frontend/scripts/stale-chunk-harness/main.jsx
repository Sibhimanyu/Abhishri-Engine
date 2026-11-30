/* eslint-disable react-refresh/only-export-components -- throwaway harness */
import { useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import ErrorBoundary from '../../src/components/ErrorBoundary.jsx';

const Lazy = lazy(() => import('./Lazy.jsx'));

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button id="open" onClick={() => setOpen(true)}>Open lazy route</button>
      <ErrorBoundary>
        <Suspense fallback={<p>loading</p>}>{open && <Lazy />}</Suspense>
      </ErrorBoundary>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Harness />);
