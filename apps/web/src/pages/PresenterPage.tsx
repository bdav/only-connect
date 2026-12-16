import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TRPCClientError } from '@trpc/client';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldAlert,
  Undo2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  InvalidActionError,
  applyAction,
  canTake,
  currentQuestion,
  hostActionSchema,
  nextAction,
  type HostAction,
  type ScoringDecision,
  type SessionState,
  type StateAction,
} from 'game';
import TimerFace from '@/components/TimerFace';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { useServerClock, type ServerClock } from '@/hooks/useServerClock';
import { useTimeUp } from '@/hooks/useTimeUp';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { type RouterOutputs, trpc } from '@/lib/trpc';

type PresenterSession = RouterOutputs['sessions']['get'];

/**
 * The host's view of a session: every clue and the connection, whether or
 * not the room has seen them yet, the controls that reveal them, and the
 * explanation, which only the host ever sees. It opens covered, in case
 * the room can see this screen too.
 */
export default function PresenterPage() {
  const { sessionId = '' } = useParams();
  const session = trpc.sessions.get.useQuery({ id: sessionId });

  if (session.isPending) return <p className="text-neutral-600">Loading…</p>;
  if (session.isError) {
    return (
      <p>
        No such session.{' '}
        <Link to="/" className="underline">
          Back to My Games
        </Link>
      </p>
    );
  }
  return <Presenter session={session.data} />;
}

/** What to tell the host when an action didn't happen. */
function refusal(error: unknown) {
  // The server says why it refused, as when signed out; an error with no
  // code never reached it
  if (error instanceof TRPCClientError && error.data?.code) {
    return error.message;
  }
  return "Couldn't reach the server, so nothing changed. Try again.";
}

/** The main button's label for the step it takes. */
function stepLabel(action: HostAction | null, state: SessionState) {
  switch (action?.type) {
    case 'REVEAL_CLUE':
      return `Reveal clue ${state.cluesRevealed + 1}`;
    case 'REVEAL_CONNECTION':
      return 'Reveal connection';
    case 'NEXT_QUESTION':
      return 'Next question';
    default:
      return 'End of the round';
  }
}

function Presenter({ session }: { session: PresenterSession }) {
  const utils = trpc.useUtils();
  const act = trpc.sessions.act.useMutation();
  const [clock, hearServerTime] = useServerClock();
  // Whether the host's own action is being saved
  const [saving, setSaving] = useState(false);
  // Time's up, if it's being saved, else settled
  const timeUp = useRef<Promise<unknown>>(Promise.resolve());
  // Changes saved elsewhere, as from another of the host's tabs
  trpc.sessions.updates.useSubscription(
    { id: session.id },
    {
      onData: ({ serverTime, ...update }) => {
        hearServerTime(serverTime);
        utils.sessions.get.setData({ id: session.id }, (cached) =>
          cached ? { ...cached, ...update } : cached,
        );
      },
    },
  );
  const [covered, setCovered] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { snapshot, settings, state } = session;
  const round = snapshot.rounds[state.round]!;
  const question = currentQuestion(snapshot, state);
  const { clues, connection, explanation } = question.content;
  const step = nextAction(snapshot, settings, state);

  const can = (action: HostAction) =>
    !saving && canTake(snapshot, settings, state, action, clock.now());

  // Only what the server returns is shown: an action counts once it's saved
  async function save(action: HostAction) {
    const next = await act.mutateAsync({ id: session.id, action });
    utils.sessions.get.setData({ id: session.id }, (cached) =>
      cached ? { ...cached, state: next } : cached,
    );
  }

  async function take(action: HostAction) {
    setError(null);
    setSaving(true);
    try {
      // After time's up, if it's on its way, so the replies come in order.
      // The host isn't stopped from acting by what they didn't do
      await timeUp.current;
      await save(action);
    } catch (failure) {
      setError(refusal(failure));
      void utils.sessions.get.invalidate({ id: session.id });
    } finally {
      setSaving(false);
    }
  }

  useTimeUp(state.timer, clock, saving, () => {
    const saved = save({ type: 'TIME_UP' });
    timeUp.current = saved.catch(() => {});
    return saved;
  });

  /** The press that toggles a clue: only the next one out, or the latest. */
  function clueToggle(index: number): HostAction | null {
    if (index === state.cluesRevealed) return { type: 'REVEAL_CLUE' };
    if (index === state.cluesRevealed - 1) return { type: 'HIDE_CLUE' };
    return null;
  }

  const connectionToggle: HostAction = state.connectionRevealed
    ? { type: 'HIDE_CONNECTION' }
    : { type: 'REVEAL_CONNECTION' };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link
          to={session.gameId ? `/games/${session.gameId}` : '/'}
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {session.gameId ? session.gameName || 'Untitled game' : 'My Games'}
        </Link>
        {!covered && (
          <button
            type="button"
            onClick={() => setCovered(true)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
          >
            <EyeOff className="size-4" aria-hidden />
            Hide screen
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Quizmaster view</h1>
          <p className="text-neutral-600">
            Round {state.round + 1}: {ROUND_TYPE_LABELS[round.type]} · Question{' '}
            {state.question + 1} of {round.questions.length} ·{' '}
            {question.codename}
          </p>
        </div>
        {!covered && (
          <button
            type="button"
            onClick={() => step && take(step)}
            disabled={!step || saving}
            className="min-w-48 rounded-md bg-neutral-900 px-5 py-3 text-lg font-medium text-white hover:bg-neutral-700 disabled:opacity-40 disabled:hover:bg-neutral-900"
          >
            {stepLabel(step, state)}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <QuestionTimer state={state} clock={clock} can={can} take={take} />

      {covered ? (
        <Cover onUncover={() => setCovered(false)} />
      ) : (
        <>
          <ol aria-label="Clues" className="mt-6 grid gap-3 sm:grid-cols-4">
            {clues.map((clue, index) => {
              const toggle = clueToggle(index);
              return (
                <li key={index}>
                  <Revealable
                    revealed={index < state.cluesRevealed}
                    label={`Clue ${index + 1}: ${clue.text}`}
                    onToggle={
                      toggle && can(toggle) ? () => take(toggle) : undefined
                    }
                  >
                    <span className="text-xs text-neutral-500">
                      Clue {index + 1}
                    </span>
                    <span className="text-lg font-medium">{clue.text}</span>
                  </Revealable>
                </li>
              );
            })}
          </ol>

          <section aria-labelledby="connection" className="mt-3">
            <Revealable
              revealed={state.connectionRevealed}
              label={`Connection: ${connection}`}
              onToggle={
                can(connectionToggle) ? () => take(connectionToggle) : undefined
              }
            >
              <h2 id="connection" className="text-xs text-neutral-500">
                Connection
              </h2>
              <span className="text-lg font-semibold">{connection}</span>
            </Revealable>
          </section>

          <section
            aria-labelledby="explanation"
            className="mt-3 rounded-md bg-amber-50 p-3"
          >
            <div className="flex items-baseline gap-2 text-xs text-neutral-600">
              <h2 id="explanation">Explanation</h2>
              <span className="inline-flex items-center gap-1">
                <EyeOff className="size-3.5" aria-hidden />
                Only you see this
              </span>
            </div>
            {explanation.trim() ? (
              <p className="mt-1">{explanation}</p>
            ) : (
              <p className="mt-1 text-neutral-500">No explanation</p>
            )}
          </section>
        </>
      )}

      {state.teams.length > 0 && (
        <Scores
          state={state}
          can={can}
          take={take}
          outcome={(action) => {
            try {
              return applyAction(
                snapshot,
                settings,
                state,
                action,
                clock.now(),
              );
            } catch (error) {
              if (error instanceof InvalidActionError) return null;
              throw error;
            }
          }}
        />
      )}

      <AudienceLink
        sessionId={session.id}
        identifier={session.audienceIdentifier}
      />
    </>
  );
}

/**
 * The question's countdown, as the audience sees it once it's started, and
 * the host's controls for it. Shown even while covered, as it gives nothing
 * away.
 */
function QuestionTimer({
  state,
  clock,
  can,
  take,
}: {
  state: SessionState;
  clock: ServerClock;
  can: (action: HostAction) => boolean;
  take: (action: HostAction) => Promise<void>;
}) {
  const { timer, timerShown } = state;
  const [seconds, setSeconds] = useState('');
  // Rendering as each second passes also stops Pause at the last
  const secondsLeft = useSecondsLeft(timer, clock);
  const setTimer: HostAction = {
    type: 'SET_TIMER',
    remainingMs: Number(seconds) * 1000,
  };
  const startOrPause: HostAction = {
    type: timer.startedAt === null ? 'START_TIMER' : 'PAUSE_TIMER',
  };
  const partway =
    timerShown &&
    timer.remainingMs > 0 &&
    timer.remainingMs !== timer.durationMs;
  const buttonClass =
    'rounded-md px-3 py-1.5 text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40';

  return (
    <section
      aria-labelledby="timer"
      className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-neutral-200 p-3 text-sm"
    >
      <div className="w-60">
        <div className="flex items-baseline gap-2 text-neutral-600">
          <h2 id="timer">Timer</h2>
          {/* Beside it, so nothing moves as it starts */}
          {!timerShown && (
            <span className="text-neutral-500">
              · Hidden until you start it
            </span>
          )}
        </div>
        <TimerFace
          timer={timer}
          secondsLeft={secondsLeft}
          className="text-3xl font-semibold tabular-nums"
        />
      </div>
      <button
        type="button"
        onClick={() => void take(startOrPause)}
        disabled={!can(startOrPause)}
        className="min-w-24 rounded-md bg-neutral-900 px-3 py-1.5 text-white hover:bg-neutral-700 disabled:opacity-40 disabled:hover:bg-neutral-900"
      >
        {timer.startedAt !== null ? 'Pause' : partway ? 'Resume' : 'Start'}
      </button>
      <button
        type="button"
        onClick={() => void take({ type: 'RESET_TIMER' })}
        disabled={!can({ type: 'RESET_TIMER' })}
        className={buttonClass}
      >
        Reset
      </button>
      <span className="inline-flex items-center gap-1">
        <input
          type="number"
          min={1}
          max={600}
          value={seconds}
          placeholder="secs"
          onChange={(e) => setSeconds(e.target.value)}
          aria-label="Seconds left"
          className="w-16 rounded-md border border-neutral-300 px-2 py-1"
        />
        <button
          type="button"
          onClick={() => void take(setTimer)}
          // Seconds the engine takes, as the server checks too
          disabled={
            !hostActionSchema.safeParse(setTimer).success || !can(setTimer)
          }
          className={buttonClass}
        >
          Set
        </button>
      </span>
    </section>
  );
}

/**
 * Each team's score, and the host's controls for it: judging its answer to
 * this question right or wrong, as the rules allow now, awarding points and
 * correcting the score by hand, and undoing the latest of these. Shown even
 * while covered, as it gives nothing away.
 */
function Scores({
  state,
  can,
  take,
  outcome,
}: {
  state: SessionState;
  can: (action: HostAction) => boolean;
  take: (action: HostAction) => Promise<void>;
  /** The state an action would lead to, or null if it can't be taken now */
  outcome: (action: StateAction) => SessionState | null;
}) {
  return (
    <section aria-labelledby="scores" className="mt-8">
      <h2 id="scores" className="text-sm text-neutral-600">
        Scores
      </h2>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {state.teams.map((team) => {
          const verdict = state.verdicts.find((v) => v.teamId === team.id);
          const judge = (correct: boolean): StateAction => ({
            type: 'JUDGE_ANSWER',
            teamId: team.id,
            correct,
          });
          // What the engine would score it, so the rules live in one place
          const points = outcome(judge(true))?.verdicts.at(-1)?.points;
          return (
            <li key={team.id}>
              <div
                role="group"
                aria-label={team.name}
                className="rounded-md border border-neutral-200 p-3"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-lg font-medium break-all">
                    {team.name}
                  </span>
                  <span className="text-3xl font-semibold tabular-nums">
                    {team.score}
                  </span>
                </div>
                <p className="min-h-5 text-sm text-neutral-600">
                  {verdict &&
                    (verdict.correct
                      ? `Right this question, +${verdict.points}`
                      : 'Wrong this question')}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <button
                    type="button"
                    onClick={() => void take(judge(true))}
                    disabled={!can(judge(true))}
                    className="rounded-md bg-green-700 px-3 py-1.5 text-white hover:bg-green-800 disabled:opacity-40 disabled:hover:bg-green-700"
                  >
                    Right{points !== undefined && ` +${points}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => void take(judge(false))}
                    disabled={!can(judge(false))}
                    className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800 disabled:opacity-40 disabled:hover:bg-red-700"
                  >
                    Wrong
                  </button>
                  <PointsByHand
                    label={`Points for ${team.name}`}
                    buttonLabel="Award"
                    initialPoints="1"
                    min={1}
                    action={(points) => ({
                      type: 'AWARD_POINTS',
                      teamId: team.id,
                      points,
                    })}
                    can={can}
                    take={take}
                  />
                </div>
                <div className="mt-2 flex text-sm">
                  <PointsByHand
                    label={`Correction for ${team.name}`}
                    // Not "Correct", which reads as judging the answer right
                    buttonLabel="Make correction"
                    initialPoints=""
                    placeholder="±"
                    min={-100}
                    action={(points) => ({
                      type: 'CORRECT_SCORE',
                      teamId: team.id,
                      points,
                    })}
                    can={can}
                    take={take}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <RecentDecisions state={state} can={can} take={take} />
    </section>
  );
}

/** Points as a change to a score: +3, −2 or 0. */
function signed(points: number) {
  if (points === 0) return '0';
  return points > 0 ? `+${points}` : `−${-points}`;
}

/** What the host decided, as the list of recent decisions names it. */
function decisionLabel(decision: ScoringDecision) {
  switch (decision.type) {
    case 'JUDGE_ANSWER':
      return decision.correct ? 'right' : 'wrong';
    case 'AWARD_POINTS':
      return 'award';
    case 'CORRECT_SCORE':
      return 'correction';
  }
}

/**
 * Undo, beside the latest scoring decisions still counting, newest first,
 * so the host sees what it would void: the first, even if it was made on
 * an earlier question.
 */
function RecentDecisions({
  state,
  can,
  take,
}: {
  state: SessionState;
  can: (action: HostAction) => boolean;
  take: (action: HostAction) => Promise<void>;
}) {
  const recent = state.decisions.slice(-5).reverse();
  return (
    <div className="mt-3 flex items-start gap-3 text-sm">
      <button
        type="button"
        onClick={() => void take({ type: 'UNDO' })}
        disabled={!can({ type: 'UNDO' })}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
      >
        <Undo2 className="size-3.5" aria-hidden />
        Undo
      </button>
      {recent.length === 0 ? (
        <p className="py-1.5 text-neutral-500">No scoring decisions to undo</p>
      ) : (
        <ol
          aria-label="Recent scoring decisions"
          className="min-w-0 space-y-1 py-1.5 text-neutral-500 [&>:first-child]:text-neutral-950"
        >
          {recent.map((decision, index) => (
            <li key={state.decisions.length - index} className="break-words">
              {state.teams.find((team) => team.id === decision.teamId)?.name}:{' '}
              {decisionLabel(decision)}, {signed(decision.points)} · Round{' '}
              {decision.round + 1}, question {decision.question + 1}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Points the host gives a team, or takes away, whatever has been judged:
 * an award or a correction.
 */
function PointsByHand({
  label,
  buttonLabel,
  initialPoints,
  placeholder,
  min,
  action,
  can,
  take,
}: {
  label: string;
  buttonLabel: string;
  initialPoints: string;
  placeholder?: string;
  min: number;
  /** The action that many points make */
  action: (points: number) => HostAction;
  can: (action: HostAction) => boolean;
  take: (action: HostAction) => Promise<void>;
}) {
  const [points, setPoints] = useState(initialPoints);
  const given = action(Number(points));
  // A whole number of points the engine takes, as the server checks too
  const valid = hostActionSchema.safeParse(given).success;

  return (
    <span className="ml-auto inline-flex items-center gap-1">
      <input
        type="number"
        min={min}
        max={100}
        value={points}
        placeholder={placeholder}
        onChange={(e) => setPoints(e.target.value)}
        aria-label={label}
        className="w-16 rounded-md border border-neutral-300 px-2 py-1"
      />
      <button
        type="button"
        onClick={() => void take(given)}
        disabled={!valid || !can(given)}
        className="rounded-md px-3 py-1.5 text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
      >
        {buttonLabel}
      </button>
    </span>
  );
}

/**
 * Where the audience screen watches, to type on a TV or scan: shown even
 * while covered, as it gives nothing away. A new link cuts off the old.
 */
function AudienceLink({
  sessionId,
  identifier,
}: {
  sessionId: string;
  identifier: string;
}) {
  const utils = trpc.useUtils();
  const newLink = trpc.sessions.newAudienceIdentifier.useMutation();
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `${window.location.origin}/watch/${identifier}`;

  // Says so for a moment, then offers to copy again
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    setError(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Couldn't copy the link. Type it in the other window instead.");
    }
  }

  async function makeNewLink() {
    setError(null);
    try {
      const made = await newLink.mutateAsync({ id: sessionId });
      utils.sessions.get.setData({ id: sessionId }, (cached) =>
        cached
          ? { ...cached, audienceIdentifier: made.audienceIdentifier }
          : cached,
      );
      setConfirming(false);
    } catch (failure) {
      setError(refusal(failure));
    }
  }

  const heading = (
    <h2 id="audience-view" className="text-sm text-neutral-600">
      Audience view
    </h2>
  );
  const alert = error && (
    <p role="alert" className="mt-2 text-sm text-red-700">
      {error}
    </p>
  );

  // While the host decides, the link that's about to go isn't shown
  if (confirming) {
    return (
      <section
        aria-labelledby="audience-view"
        className="mt-8 min-h-40 rounded-md border border-neutral-200 p-4"
      >
        {heading}
        <p className="mt-1 text-lg font-semibold">Make a new audience link?</p>
        <p className="mt-1 text-sm text-neutral-700">
          Screens watching at the current link will stop showing the quiz until
          they open the new one.
        </p>
        <div className="mt-3 flex gap-2 text-sm">
          <button
            type="button"
            onClick={makeNewLink}
            disabled={newLink.isPending}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-white hover:bg-neutral-700 disabled:opacity-40"
          >
            Make a new link
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-md px-3 py-1.5 text-neutral-700 hover:bg-neutral-100"
          >
            Cancel
          </button>
        </div>
        {alert}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="audience-view"
      className="mt-8 flex min-h-40 flex-wrap items-center gap-6 rounded-md border border-neutral-200 p-4"
    >
      <QRCodeSVG
        value={url}
        size={128}
        role="img"
        aria-label="QR code for the audience view's link"
      />
      <div className="min-w-0 flex-1">
        {heading}
        <p className="text-4xl font-semibold break-all">{identifier}</p>
        {/* Copies it, to open the audience view in another window here */}
        <button
          type="button"
          onClick={copyLink}
          title="Copy link"
          className="-mx-2 mt-1 flex w-fit max-w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
        >
          <span className="break-all">{url.replace(/^https?:\/\//, '')}</span>
          {copied ? (
            <Check className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <Copy className="size-3.5 shrink-0" aria-hidden />
          )}
          <span className="sr-only">{copied ? 'Copied' : 'Copy link'}</span>
        </button>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="-mx-2 mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
        >
          <RefreshCw className="size-3.5" aria-hidden />
          New link
        </button>
        {alert}
      </div>
    </section>
  );
}

/** What covers the screen until the host says only they can see it. */
function Cover({ onUncover }: { onUncover: () => void }) {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-md border border-dashed border-neutral-300 bg-neutral-50 px-6 py-12 text-center">
      <ShieldAlert className="size-8 text-neutral-500" aria-hidden />
      <p className="text-lg font-medium">Only you should see this screen</p>
      <p className="max-w-md text-neutral-600">
        It shows every clue and answer before the room does. Check it isn&apos;t
        on the TV, being shared, or where the players can see it.
      </p>
      <button
        type="button"
        onClick={onUncover}
        className="mt-2 rounded-md bg-neutral-900 px-5 py-2 text-white hover:bg-neutral-700"
      >
        Show clues and answers
      </button>
    </div>
  );
}

/**
 * Something the host always sees, marked by whether the room has too.
 * Pressing it shows or hides it, when that can be done now.
 */
function Revealable({
  revealed,
  label,
  onToggle,
  children,
}: {
  revealed: boolean;
  label: string;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const look = `flex h-full w-full flex-col gap-1 rounded-md border p-3 text-left ${
    revealed
      ? 'border-neutral-900 bg-white'
      : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-500'
  }`;
  // Pressable ones say what pressing does while hovered or focused, in the
  // status's place, so the card never changes size
  const swap = onToggle
    ? 'group-hover:hidden group-focus-visible:hidden'
    : undefined;
  const status = (
    <span className="mt-auto pt-1 text-xs">
      <span className={`inline-flex items-center gap-1 ${swap ?? ''}`}>
        {revealed ? (
          <>
            <Eye className="size-3.5" aria-hidden />
            Revealed
          </>
        ) : (
          <>
            <EyeOff className="size-3.5" aria-hidden />
            Hidden
          </>
        )}
      </span>
      {onToggle && (
        <span className="hidden items-center gap-1 text-neutral-950 group-hover:inline-flex group-focus-visible:inline-flex">
          {revealed ? (
            <>
              <EyeOff className="size-3.5" aria-hidden />
              Hide from the room
            </>
          ) : (
            <>
              <Eye className="size-3.5" aria-hidden />
              Show to the room
            </>
          )}
        </span>
      )}
    </span>
  );

  if (!onToggle) {
    return (
      <div className={look}>
        {children}
        {status}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={revealed}
      onClick={onToggle}
      className={`${look} group cursor-pointer hover:border-solid hover:border-neutral-900 hover:shadow-sm`}
    >
      {children}
      {status}
    </button>
  );
}
