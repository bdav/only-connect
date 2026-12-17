import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  Flag,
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
  playTimerStarts,
  type HostAction,
  type QuestionInPlay,
  type ScoringDecision,
  type SessionState,
  type StateAction,
} from 'game';
import { ConfirmFinish } from '@/components/ConfirmFinish';
import {
  ConnectionsStepLabel,
  ConnectionsToReveal,
} from '@/components/ConnectionsPresenter';
import { AnswerJudging } from '@/components/HostQuestion';
import {
  MissingVowelsStepLabel,
  MissingVowelsToReveal,
} from '@/components/MissingVowelsPresenter';
import { PausedNotice } from '@/components/PausedNotice';
import {
  SequencesStepLabel,
  SequencesToReveal,
} from '@/components/SequencesPresenter';
import { SessionQuestions } from '@/components/SessionQuestions';
import { WallStepLabel, WallToReveal } from '@/components/WallPresenter';
import TimerFace from '@/components/TimerFace';
import { useHostedSession, type PausedBy } from '@/hooks/useHostedSession';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { type ServerClock } from '@/hooks/useServerClock';
import { type HostControls } from '@/lib/hostControls';
import { isReadable } from '@/lib/isReadable';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { refusal, refusalCode } from '@/lib/refusal';
import { retryDelay, shouldRetry } from '@/lib/retry';
import { SESSION_STATUS_LABELS } from '@/lib/sessionLabels';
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
  const reopened = useReopen(sessionId);
  // Where useHostedSession starts from, read once any pause is saved, so a
  // timer that ran on while the page was closed never runs out here first.
  // Not cached once left, as it's only that session as it was when read, so
  // coming back would show it old
  const { data, error, isPending, failureCount } = trpc.sessions.get.useQuery(
    { id: sessionId },
    {
      enabled: reopened.settled,
      gcTime: 0,
      retry: shouldRetry,
      retryDelay,
    },
  );
  // The latest of a shape this build knows, kept if it's read again in
  // another, or can't be
  const [readable, setReadable] = useState<PresenterSession>();
  if (data && isReadable(data) && data !== readable) setReadable(data);

  if (refusalCode(error) === 'NOT_FOUND') {
    return (
      <p>
        No such session.{' '}
        <Link to="/" className="underline">
          Back to My Games
        </Link>
      </p>
    );
  }
  if (readable?.id === sessionId) {
    return (
      <Presenter
        key={readable.id}
        session={readable}
        pausedOnReopen={reopened.paused}
      />
    );
  }
  if (data) return <PausedNotice paused="OUTDATED" />;
  if (isPending) {
    return (
      <p role="status" className="text-neutral-600">
        {failureCount > 0 || reopened.failureCount > 0
          ? "Can't reach the server. Trying again…"
          : 'Loading…'}
      </p>
    );
  }
  return (
    <p role="alert" className="text-red-700">
      {refusal(error)}
    </p>
  );
}

/**
 * Asks the server, once as the page opens, to pause the timer if it's
 * running, as the presenter was closed or reloaded (`sessions.reopen`). Not
 * as it reconnects, when the timer runs on (#13). Asking twice is harmless,
 * so it's asked until answered. Says whether it paused, and whether asking
 * is `settled`: answered, or given up on.
 */
function useReopen(sessionId: string) {
  const reopen = trpc.sessions.reopen.useMutation({
    retry: shouldRetry,
    retryDelay,
  });
  const { mutate } = reopen;
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (asked.current === sessionId) return;
    asked.current = sessionId;
    mutate({ id: sessionId });
  }, [sessionId, mutate]);
  return {
    settled: reopen.isSuccess || reopen.isError,
    paused: reopen.data?.paused ?? false,
    failureCount: reopen.failureCount,
  };
}

function Presenter({
  session,
  pausedOnReopen,
}: {
  session: PresenterSession;
  /** Whether opening the page paused the timer */
  pausedOnReopen: boolean;
}) {
  const {
    state,
    audienceIdentifier,
    hearIdentifier,
    clock,
    take,
    saving,
    paused,
    failure,
  } = useHostedSession(session);
  const [covered, setCovered] = useState(true);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  // The timer as opening the page paused it, said so until it changes
  const [pausedTimer, setPausedTimer] = useState(
    pausedOnReopen
      ? { ...state.timer, round: state.round, question: state.question }
      : null,
  );
  if (
    pausedTimer &&
    (state.timer.startedAt !== null ||
      state.timer.remainingMs !== pausedTimer.remainingMs ||
      state.round !== pausedTimer.round ||
      state.question !== pausedTimer.question)
  ) {
    setPausedTimer(null);
  }
  const { snapshot, settings } = session;
  const round = snapshot.rounds[state.round]!;
  const question = currentQuestion(snapshot, state);
  const step = nextAction(snapshot, settings, state);

  const ready = !saving && !paused;
  const can = (action: HostAction) =>
    ready && canTake(snapshot, settings, state, action, clock.now());

  /** The state an action would lead to, or null if it can't be taken now. */
  function outcome(action: StateAction) {
    try {
      // Only looked at, never kept, so it needs no sequence
      return applyAction(snapshot, settings, state, action, clock.now(), 0);
    } catch (error) {
      if (error instanceof InvalidActionError) return null;
      throw error;
    }
  }

  const back = (
    <Link
      to={session.gameId ? `/games/${session.gameId}` : '/'}
      className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {session.gameId ? session.gameName || 'Untitled game' : 'My Games'}
    </Link>
  );
  const questions = (
    <SessionQuestions snapshot={snapshot} state={state} can={can} take={take} />
  );
  const audienceLink = (
    <AudienceLink
      sessionId={session.id}
      identifier={audienceIdentifier}
      onNewIdentifier={hearIdentifier}
      paused={paused}
    />
  );
  // Over the page, so nothing on it moves as it comes and goes
  const pausedBanner = paused && (
    <div className="fixed inset-x-4 top-3 z-10 mx-auto w-fit">
      <PausedNotice paused={paused} />
    </div>
  );

  if (state.result !== null) {
    return (
      <>
        {pausedBanner}
        <div className="text-sm">{back}</div>
        <h1 className="mt-2 text-2xl font-semibold">Quizmaster view</h1>
        <p className="text-neutral-600">
          Finished · {SESSION_STATUS_LABELS[state.result]}
        </p>
        {state.teams.length > 0 && <FinalScores state={state} />}
        {session.gameId && (
          <p className="mt-3 text-sm text-neutral-600">
            To play it again, start another session from its game.
          </p>
        )}
        {questions}
        {audienceLink}
      </>
    );
  }

  const endsEarly = outcome({ type: 'FINISH' })?.result === 'ENDED_EARLY';

  return (
    <>
      {/* While it's open, the dialog says so, as it covers the page */}
      {!confirmingFinish && pausedBanner}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {back}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.currentTarget.focus();
              setConfirmingFinish(true);
            }}
            // Or the dialog would hide why that action failed, and couldn't
            // be closed until it was saved
            disabled={!ready}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 disabled:opacity-40"
          >
            <Flag className="size-4" aria-hidden />
            {endsEarly ? 'End session early' : 'Finish session'}
          </button>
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
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void take({ type: 'SKIP_QUESTION' })}
              disabled={!can({ type: 'SKIP_QUESTION' })}
              className="rounded-md px-4 py-3 text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={(event) => {
                // Asked about first, as it can't be undone and stands where
                // the last reveal's button just was
                if (step?.type === 'FINISH') {
                  event.currentTarget.focus();
                  setConfirmingFinish(true);
                } else if (step) void take(step);
              }}
              disabled={!step || !ready}
              className="min-w-48 rounded-md bg-neutral-900 px-5 py-3 text-lg font-medium text-white hover:bg-neutral-700 disabled:opacity-40 disabled:hover:bg-neutral-900"
            >
              <StepLabel
                step={step}
                question={question}
                teams={state.teams}
                endOfRound={state.question === round.questions.length - 1}
              />
            </button>
          </div>
        )}
      </div>
      {confirmingFinish && (
        <ConfirmFinish
          endsEarly={endsEarly}
          state={state}
          saving={saving}
          paused={paused}
          failure={failure}
          onFinish={() => void take({ type: 'FINISH' })}
          onCancel={() => setConfirmingFinish(false)}
        />
      )}
      {/* While it's open, the dialog says why it couldn't finish */}
      {failure && !confirmingFinish && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {failure}
        </p>
      )}

      <QuestionTimer
        state={state}
        question={question}
        clock={clock}
        can={can}
        take={take}
        pausedOnReopen={pausedTimer !== null}
      />

      {covered ? (
        <Cover onUncover={() => setCovered(false)} />
      ) : (
        <QuestionToReveal
          question={question}
          teams={state.teams}
          can={can}
          take={take}
          outcome={outcome}
        />
      )}

      {state.teams.length > 0 && (
        <Scores
          state={state}
          question={question}
          can={can}
          take={take}
          outcome={outcome}
        />
      )}

      {questions}
      {audienceLink}
    </>
  );
}

/** Each team's score once the session is finished. */
function FinalScores({ state }: { state: SessionState }) {
  return (
    <section aria-labelledby="final-scores" className="mt-6">
      <h2 id="final-scores" className="text-lg font-semibold">
        Final scores
      </h2>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {state.teams.map((team) => (
          <li
            key={team.id}
            className="flex items-baseline justify-between gap-3 rounded-md border border-neutral-200 p-3"
          >
            <span className="text-lg font-medium break-all">{team.name}</span>
            <span className="text-3xl font-semibold tabular-nums">
              {team.score}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What the host sees of the question and what reveals it, by its round type.
 * With no default, so one joining SESSION_ROUND_TYPES needs its own case in
 * each switch here to typecheck.
 */
function QuestionToReveal({
  question,
  teams,
  can,
  take,
  outcome,
}: HostControls & {
  question: QuestionInPlay;
  teams: SessionState['teams'];
  outcome: (action: StateAction) => SessionState | null;
}): ReactElement {
  switch (question.roundType) {
    case 'CONNECTIONS':
      return <ConnectionsToReveal question={question} can={can} take={take} />;
    case 'SEQUENCES':
      return <SequencesToReveal question={question} can={can} take={take} />;
    case 'WALL':
      return (
        <WallToReveal
          question={question}
          teams={teams}
          can={can}
          take={take}
          outcome={outcome}
        />
      );
    case 'MISSING_VOWELS':
      return (
        <MissingVowelsToReveal question={question} can={can} take={take} />
      );
  }
}

/**
 * Judging a team's answer, by the question's round type: what it was judged,
 * on a line of its own, then the controls.
 */
function Judging({
  question,
  ...judging
}: HostControls & {
  question: QuestionInPlay;
  teamId: string;
  outcome: (action: StateAction) => SessionState | null;
}): ReactElement | null {
  switch (question.roundType) {
    // Each team answers once, right or wrong, as Connections and Sequences do
    case 'CONNECTIONS':
    case 'SEQUENCES':
      return <AnswerJudging verdicts={question.play.verdicts} {...judging} />;
    // Each team answers each puzzle once, until one is right
    case 'MISSING_VOWELS':
      return (
        <AnswerJudging
          verdicts={question.play.verdicts}
          answering="puzzle"
          {...judging}
        />
      );
    // The playing team names each group's connection in its row of the wall
    case 'WALL':
      return null;
  }
}

/** What the main button says it does: a step of the question's, or after it. */
function StepLabel({
  step,
  question,
  teams,
  endOfRound,
}: {
  step: ReturnType<typeof nextAction>;
  question: QuestionInPlay;
  teams: SessionState['teams'];
  endOfRound: boolean;
}): ReactElement | null {
  // While the room plays the question itself, as a wall's tiles, or once
  // the session is finished, when there's no main button
  if (!step) {
    return question.roundType === 'WALL' ? (
      <WallStepLabel step={step} play={question.play} teams={teams} />
    ) : null;
  }
  if (step.type === 'FINISH') return <>Finish</>;
  if (step.type === 'NEXT_QUESTION') {
    return <>{endOfRound ? 'Next round' : 'Next question'}</>;
  }
  switch (question.roundType) {
    case 'CONNECTIONS':
      return <ConnectionsStepLabel step={step} play={question.play} />;
    case 'SEQUENCES':
      return <SequencesStepLabel step={step} play={question.play} />;
    case 'WALL':
      return <WallStepLabel step={step} play={question.play} teams={teams} />;
    case 'MISSING_VOWELS':
      return <MissingVowelsStepLabel step={step} play={question.play} />;
  }
}

/**
 * The question's countdown, as the audience sees it once it's started, and
 * the host's controls for it. Shown even while covered, as it gives nothing
 * away.
 */
function QuestionTimer({
  state,
  question,
  clock,
  can,
  take,
  pausedOnReopen,
}: HostControls & {
  state: SessionState;
  question: QuestionInPlay;
  clock: ServerClock;
  /** Whether it's still as opening the page paused it */
  pausedOnReopen: boolean;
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
            <span className="text-neutral-500">· Hidden until it starts</span>
          )}
        </div>
        <TimerFace
          timer={timer}
          secondsLeft={secondsLeft}
          className="text-3xl font-semibold tabular-nums"
        />
        {pausedOnReopen && (
          <p className="text-neutral-600">Paused when this page reopened</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => void take(startOrPause)}
        disabled={!can(startOrPause)}
        className="min-w-24 rounded-md bg-neutral-900 px-3 py-1.5 text-white hover:bg-neutral-700 disabled:opacity-40 disabled:hover:bg-neutral-900"
      >
        {timerControlLabel({
          running: timer.startedAt !== null,
          byPlay: playTimerStarts(question.roundType) === 'BY_PLAY',
          // Started in this visit, or able to be, on coming back to it
          resumable: timerShown || can({ type: 'START_TIMER' }),
          partway,
        })}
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
 * What the timer's main control does: Pause, Resume or Start. One its round
 * type's play starts has no Start: it reads Pause, disabled, until play has
 * started it, then Resume once paused or reset, or on coming back to it.
 */
function timerControlLabel({
  running,
  byPlay,
  resumable,
  partway,
}: {
  running: boolean;
  byPlay: boolean;
  resumable: boolean;
  partway: boolean;
}) {
  if (running) return 'Pause';
  if (byPlay) return resumable ? 'Resume' : 'Pause';
  return partway ? 'Resume' : 'Start';
}

/**
 * Each team's score, and the host's controls for it: judging its answer to
 * this question right or wrong, as the rules allow now, awarding points and
 * correcting the score by hand, and undoing the latest of these. Shown even
 * while covered, as it gives nothing away.
 */
function Scores({
  state,
  question,
  can,
  take,
  outcome,
}: HostControls & {
  state: SessionState;
  question: QuestionInPlay;
  /** The state an action would lead to, or null if it can't be taken now */
  outcome: (action: StateAction) => SessionState | null;
}) {
  return (
    <section aria-labelledby="scores" className="mt-8">
      <h2 id="scores" className="text-sm text-neutral-600">
        Scores
      </h2>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {state.teams.map((team) => (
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
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Judging
                  question={question}
                  teamId={team.id}
                  can={can}
                  take={take}
                  outcome={outcome}
                />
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
        ))}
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
}: HostControls & {
  state: SessionState;
}) {
  const recent = state.decisions.slice(-5).reverse();
  // The one the host sees, so never one they don't
  const undo: HostAction | null = recent[0]
    ? { type: 'UNDO', decision: recent[0].sequence }
    : null;
  return (
    <div className="mt-3 flex items-start gap-3 text-sm">
      <button
        type="button"
        onClick={() => undo && void take(undo)}
        disabled={!undo || !can(undo)}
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
          {recent.map((decision) => (
            <li key={decision.sequence} className="break-words">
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
}: HostControls & {
  label: string;
  buttonLabel: string;
  initialPoints: string;
  placeholder?: string;
  min: number;
  /** The action that many points make */
  action: (points: number) => HostAction;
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
  onNewIdentifier,
  paused,
}: {
  sessionId: string;
  identifier: string;
  onNewIdentifier: (identifier: string) => void;
  paused: PausedBy | null;
}) {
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
      onNewIdentifier(made.audienceIdentifier);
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
            disabled={newLink.isPending || paused !== null}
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
        <div className="-mx-2 mt-1 flex items-center text-neutral-600">
          <button
            type="button"
            onClick={copyLink}
            title="Copy link"
            className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-neutral-100 hover:text-neutral-950"
          >
            <span className="break-all">{url.replace(/^https?:\/\//, '')}</span>
            {copied ? (
              <Check className="size-3.5 shrink-0" aria-hidden />
            ) : (
              <Copy className="size-3.5 shrink-0" aria-hidden />
            )}
            <span className="sr-only">{copied ? 'Copied' : 'Copy link'}</span>
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open audience screen in a new tab"
            title="Open audience screen in a new tab"
            className="rounded-md p-1.5 hover:bg-neutral-100 hover:text-neutral-950"
          >
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={paused !== null}
          className="-mx-2 mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 disabled:opacity-40"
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
