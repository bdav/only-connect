import { useCallback, useMemo, useState } from 'react';

/** The server's clock, as this screen works it out. */
export type ServerClock = {
  /** The server's time, in ms since the epoch */
  now: () => number;
  /** Whether the server has said yet; until it has, this screen's is used */
  known: boolean;
};

/**
 * The server's clock, whatever this screen's own says, and `hear`, to give
 * it the server's time from each update as it arrives.
 *
 * An update's time is already old by however long it took to arrive, so the
 * furthest ahead heard so far is the nearest to right, and a late update
 * changes nothing. Counted on `performance.now()`, which putting this
 * screen's clock right doesn't move.
 */
export function useServerClock(): [
  clock: ServerClock,
  hear: (serverTime: number) => void,
] {
  const [offset, setOffset] = useState<number | null>(null);
  const clock = useMemo(
    () => ({
      now: () => performance.now() + (offset ?? performance.timeOrigin),
      known: offset !== null,
    }),
    [offset],
  );
  const hear = useCallback((serverTime: number) => {
    const heard = serverTime - performance.now();
    setOffset((best) => (best === null ? heard : Math.max(best, heard)));
  }, []);
  return [clock, hear];
}
