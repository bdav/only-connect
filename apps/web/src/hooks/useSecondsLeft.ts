import { useCallback, useSyncExternalStore } from 'react';
import { timeLeft, type Timer } from 'game';
import { type ServerClock } from './useServerClock';

/**
 * The whole seconds a timer shows, counted down here from when the server
 * started it (ADR-0001). Renders again as each second passes.
 */
export function useSecondsLeft(timer: Timer, clock: ServerClock) {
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
    Math.ceil(timeLeft(timer, clock.now()) / 1000),
  );
}
