import { type Timer } from 'game';

/**
 * What a timer shows on either screen: minutes and seconds, then "Time's
 * up" once the server has taken it as run out.
 */
export default function TimerFace({
  timer,
  secondsLeft,
  className,
}: {
  timer: Timer;
  /** From useSecondsLeft */
  secondsLeft: number;
  className?: string;
}) {
  const timeIsUp = timer.startedAt === null && timer.remainingMs === 0;
  const seconds = String(secondsLeft % 60).padStart(2, '0');
  return (
    <p role="timer" className={className}>
      {timeIsUp ? "Time's up" : `${Math.floor(secondsLeft / 60)}:${seconds}`}
    </p>
  );
}
