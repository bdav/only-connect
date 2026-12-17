import { useEffect, useEffectEvent } from 'react';
import { timeLeft, type Timer } from 'game';
import { type ServerClock } from './useServerClock';

// After the countdown's end here, so it has ended on the server too
const GRACE_MS = 250;

/**
 * Takes "time's up" once the running timer has counted down to nothing, as
 * the presenter does for both screens, waiting while it's `busy` with
 * another action. The host didn't ask for it, so if it's refused it's
 * quietly tried again, less and less often, until the timer changes.
 */
export function useTimeUp(
  timer: Timer,
  clock: ServerClock,
  busy: boolean,
  takeTimeUp: () => Promise<void>,
) {
  const isBusy = useEffectEvent(() => busy);
  const take = useEffectEvent(takeTimeUp);

  useEffect(() => {
    if (timer.startedAt === null || !clock.known) return;
    let over = false;
    let waiting: ReturnType<typeof setTimeout>;
    let retryMs = 1_000;
    const next = (ms: number) => {
      if (!over) waiting = setTimeout(send, ms);
    };
    const send = async () => {
      if (isBusy()) return next(50);
      try {
        await take();
      } catch {
        next(retryMs);
        retryMs *= 2;
      }
    };
    next(timeLeft(timer, clock.now()) + GRACE_MS);
    return () => {
      over = true;
      clearTimeout(waiting);
    };
  }, [timer, clock]);
}
