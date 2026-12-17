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

/** One waiting in full for the host to start it. */
export function newTimer(durationMs: number): Timer {
  return { durationMs, remainingMs: durationMs, startedAt: null };
}

/** What a timer has left `at` a time on the server's clock, in ms. */
export function timeLeft(timer: Timer, at: number): number {
  if (timer.startedAt === null) return timer.remainingMs;
  // A clock put back since never gives time back
  const elapsed = Math.max(0, at - timer.startedAt);
  return Math.max(0, timer.remainingMs - elapsed);
}
