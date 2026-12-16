import { useCallback, useSyncExternalStore } from 'react';
import { timeLeft, type Timer } from 'game';

/**
 * The whole seconds a timer shows, counted down here from when the server
 * started it (ADR-0001). `clockOffset` is how far the server's clock is
 * ahead of this screen's, in ms, so a wrong clock counts down the same.
 */
export function useSecondsLeft(timer: Timer, clockOffset: number) {
  const running = timer.startedAt !== null;
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!running) return () => {};
      // Looks often, and renders only when the second shown changes
      const ticking = setInterval(onChange, 100);
      return () => clearInterval(ticking);
    },
    [running],
  );
  return useSyncExternalStore(subscribe, () =>
    Math.ceil(timeLeft(timer, Date.now() + clockOffset) / 1000),
  );
}
