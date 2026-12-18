import {
  useEffect,
  useEffectEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  normalizeAudienceIdentifier,
  type PublicView,
  type QuestionView,
  type Timer,
} from 'game';
import { ConnectionsAudience } from '@/components/ConnectionsAudience';
import { WallAudience } from '@/components/WallAudience';
import { MissingVowelsAudience } from '@/components/MissingVowelsAudience';
import { SequencesAudience } from '@/components/SequencesAudience';
import TimerFace from '@/components/TimerFace';
import { useLiveSession } from '@/hooks/useLiveSession';
import { useReload } from '@/hooks/useReload';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { type ServerClock } from '@/hooks/useServerClock';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { trpc } from '@/lib/trpc';

/** The audience screen, signed out, at `/watch/<identifier>`. */
export default function AudiencePage() {
  const { identifier: typed = '' } = useParams();
  const identifier = normalizeAudienceIdentifier(typed);
  const navigate = useNavigate();

  // "Frosty Toucan", typed on a TV, shows as the link the presenter gave
  useEffect(() => {
    if (typed !== identifier) {
      navigate(`/watch/${identifier}`, { replace: true });
    }
  }, [typed, identifier, navigate]);

  return <Audience key={identifier} identifier={identifier} />;
}

/**
 * The Public View of the session at an identifier, following the
 * presenter's every change, and through a dropped connection or a deploy by
 * itself, as nobody is at its controls: it has none. It only ever receives
 * what the room may see. Plain until the theme (milestone 9).
 */
function Audience({ identifier }: { identifier: string }) {
  const {
    latest: view,
    clock,
    connectionStatus,
    reconnecting,
    outdated,
  } = useLiveSession(
    trpc.sessions.watch,
    { identifier },
    { enabled: identifier !== '' },
  );

  const { mayReload, reload } = useReload();
  // Not while it can't be reached, when there may be no page to load
  const reloading = outdated && mayReload && !reconnecting;
  const reloadNow = useEffectEvent(reload);
  useEffect(() => {
    if (reloading) reloadNow();
  }, [reloading]);

  let content;
  // Including when the link has no identifier, so there's none to watch
  if (connectionStatus === 'closed') {
    content = (
      <Message>
        No quiz is showing at {identifier || 'this link'}. Check the link with
        your quizmaster: they may have made a new one.
      </Message>
    );
  } else if (!view) {
    content = <Message>Connecting…</Message>;
  } else if (view.finished) {
    content = <FinalScores scores={view.scoreboard} />;
  } else {
    content = <Question view={view} clock={clock} />;
  }
  return (
    <main className="min-h-screen bg-white p-6 sm:p-10">
      {content}
      {view && (reconnecting || outdated) && (
        <p
          role="status"
          className="fixed right-4 bottom-4 text-lg text-neutral-500"
        >
          Reconnecting…
        </p>
      )}
    </main>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="mx-auto mt-24 max-w-xl text-center text-2xl text-neutral-600">
      {children}
    </p>
  );
}

/** What the link shows once the session is finished. */
function FinalScores({ scores }: { scores: PublicView['scoreboard'] }) {
  // A session from before teams has no scores
  if (scores.length === 0) return <Message>The quiz is over.</Message>;
  return (
    <div className="mx-auto mt-16 max-w-6xl">
      <h1 className="text-center text-5xl font-bold">Final scores</h1>
      <Scoreboard scores={scores} />
    </div>
  );
}

function Question({
  view,
  clock,
}: {
  view: Extract<PublicView, { finished: false }>;
  clock: ServerClock;
}) {
  return (
    <div className="mx-auto max-w-6xl">
      {/* As tall with the timer as without, so nothing moves as it starts */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6">
        <p className="text-xl text-neutral-600">
          Round {view.round + 1}: {ROUND_TYPE_LABELS[view.roundType]} · Question{' '}
          {view.question + 1} of {view.questionsInRound}
        </p>
        {view.timer && <QuestionTimer timer={view.timer} clock={clock} />}
      </div>
      <RevealedQuestion view={view} />
      {view.scoreboard.length > 0 && <Scoreboard scores={view.scoreboard} />}
    </div>
  );
}

/**
 * What the room may see of the question, by its round type. With no default,
 * so one joining SESSION_ROUND_TYPES needs its own case to typecheck.
 */
function RevealedQuestion({ view }: { view: QuestionView }): ReactElement {
  switch (view.roundType) {
    case 'CONNECTIONS':
      return <ConnectionsAudience view={view} />;
    case 'SEQUENCES':
      return <SequencesAudience view={view} />;
    case 'WALL':
      return <WallAudience view={view} />;
    case 'MISSING_VOWELS':
      return <MissingVowelsAudience view={view} />;
  }
}

function QuestionTimer({ timer, clock }: { timer: Timer; clock: ServerClock }) {
  return (
    <TimerFace
      timer={timer}
      secondsLeft={useSecondsLeft(timer, clock)}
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
