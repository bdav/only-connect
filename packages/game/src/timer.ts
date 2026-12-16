/**
 * A countdown, held as what was left when it last started or stopped, never
 * ticked down: each screen works out the rest from when it started
 * (ADR-0001). Stopped with nothing left, the time is up.
 */
export type Timer = {
  /** What it's reset to */
  durationMs: number;
  /** What was left at `startedAt`, or is left while it's stopped */
  remainingMs: number;
  /** When it was started, on the server's clock; null while stopped */
  startedAt: number | null;
};

/**
 * A Connections question's, waiting in full: the traditional 40 seconds
 * (plan.md §7.2), whatever the game's `timers` setting, as the host starts
 * it by hand until milestone 4 (#10).
 */
export function newTimer(): Timer {
  return { durationMs: 40_000, remainingMs: 40_000, startedAt: null };
}

/** What a timer has left `at` a time on the server's clock, in ms. */
export function timeLeft(timer: Timer, at: number): number {
  if (timer.startedAt === null) return timer.remainingMs;
  // A clock put back since never gives time back
  const elapsed = Math.max(0, at - timer.startedAt);
  return Math.max(0, timer.remainingMs - elapsed);
}
