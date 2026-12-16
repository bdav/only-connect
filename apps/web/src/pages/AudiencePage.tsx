import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { normalizeAudienceIdentifier, type PublicView, type Timer } from 'game';
import TimerFace from '@/components/TimerFace';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { trpc } from '@/lib/trpc';

/**
 * The audience screen, signed out, at `/watch/<identifier>`: the Public
 * View of the session there, following the presenter's every change. It
 * only ever receives what the room may see, and has no controls. Plain
 * until the theme (milestone 9).
 */
export default function AudiencePage() {
  const { identifier: typed = '' } = useParams();
  const identifier = normalizeAudienceIdentifier(typed);
  const navigate = useNavigate();
  // How far the server's clock is ahead of this screen's, in ms
  const [clockOffset, setClockOffset] = useState(0);
  const watch = trpc.sessions.watch.useSubscription(
    { identifier },
    {
      enabled: identifier !== '',
      onData: ({ serverTime }) => setClockOffset(serverTime - Date.now()),
    },
  );

  // "Frosty Toucan", typed on a TV, shows as the link the presenter gave
  useEffect(() => {
    if (typed !== identifier) {
      navigate(`/watch/${identifier}`, { replace: true });
    }
  }, [typed, identifier, navigate]);

  let content;
  if (watch.status === 'error' || identifier === '') {
    content = (
      <Message>
        No quiz is showing at {identifier || 'this link'}. Check the link with
        your quizmaster: they may have made a new one.
      </Message>
    );
  } else if (!watch.data) {
    content = <Message>Connecting…</Message>;
  } else {
    content = <Question view={watch.data} clockOffset={clockOffset} />;
  }
  return <main className="min-h-screen bg-white p-6 sm:p-10">{content}</main>;
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="mx-auto mt-24 max-w-xl text-center text-2xl text-neutral-600">
      {children}
    </p>
  );
}

function Question({
  view,
  clockOffset,
}: {
  view: PublicView;
  clockOffset: number;
}) {
  return (
    <div className="mx-auto max-w-6xl">
      {/* As tall with the timer as without, so nothing moves as it starts */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6">
        <p className="text-xl text-neutral-600">
          Round {view.round + 1}: {ROUND_TYPE_LABELS[view.roundType]} · Question{' '}
          {view.question + 1} of {view.questionsInRound}
        </p>
        {view.timer && (
          <Countdown timer={view.timer} clockOffset={clockOffset} />
        )}
      </div>
      <ol
        aria-label="Clues"
        className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Array.from({ length: view.clueCount }, (_, index) => {
          const clue = view.clues[index];
          return (
            <li
              key={index}
              className={`flex min-h-32 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-semibold ${
                clue
                  ? 'border-neutral-900'
                  : 'border-dashed border-neutral-300 bg-neutral-50'
              }`}
            >
              {clue?.text}
            </li>
          );
        })}
      </ol>
      <section
        aria-label="Connection"
        className={`mt-6 flex min-h-24 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-bold ${
          view.connection
            ? 'border-neutral-900'
            : 'border-dashed border-neutral-300 bg-neutral-50'
        }`}
      >
        {view.connection}
      </section>
      {view.scoreboard.length > 0 && <Scoreboard scores={view.scoreboard} />}
    </div>
  );
}

function Countdown({
  timer,
  clockOffset,
}: {
  timer: Timer;
  clockOffset: number;
}) {
  return (
    <TimerFace
      timer={timer}
      secondsLeft={useSecondsLeft(timer, clockOffset)}
      className="text-6xl font-bold tabular-nums"
    />
  );
}

function Scoreboard({ scores }: { scores: PublicView['scoreboard'] }) {
  return (
    <section aria-label="Scores" className="mt-10">
      <ul className="flex flex-wrap justify-center gap-6">
        {scores.map((team, index) => (
          <li
            key={index}
            className="flex min-w-56 items-baseline justify-between gap-6 rounded-lg bg-neutral-900 px-6 py-4 text-white"
          >
            <span className="text-2xl font-medium break-all">{team.name}</span>
            <span className="text-5xl font-bold tabular-nums">
              {team.score}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
