import { useEffect, useState } from 'react';

const ONCE_OPEN_MS = 60_000;

/**
 * Reloading a page too old to read what the server sends, at most once a
 * minute: not until it has been open that long. After a deploy the server may
 * be new for a few minutes before the web app is, or the other way round, and
 * until both are, reloading gets the same page again.
 */
export function useReload(): { mayReload: boolean; reload: () => void } {
  // Counted since the page was loaded, so it starts again with each reload
  const [mayReload, setMayReload] = useState(
    () => performance.now() >= ONCE_OPEN_MS,
  );
  useEffect(() => {
    if (mayReload) return;
    const waiting = setTimeout(
      () => setMayReload(true),
      ONCE_OPEN_MS - performance.now(),
    );
    return () => clearTimeout(waiting);
  }, [mayReload]);
  return { mayReload, reload: () => window.location.reload() };
}
