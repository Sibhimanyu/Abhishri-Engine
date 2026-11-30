import { useEffect, useRef } from 'react';

/** Keeps the active tab of a sideways-scrolling row in view (phones). Put the ref on the row. */
export function useActiveInView(activeKey) {
  const row = useRef(null);
  useEffect(() => {
    row.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeKey]);
  return row;
}
