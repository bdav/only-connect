import {
  InvalidActionError,
  checkNamesLatest,
  refuse,
  refuseFinished,
  type HostAction,
  type LoggedAction,
  type PlayAction,
  type ServerAction,
  type StateAction,
} from './hostActions.js';
import {
  playAfterVoided,
  playAtTimeUp,
  playWaits,
  playSteps,
  playTimerMs,
  playTimerSpans,
  playTimerStarts,
  isUnderWay,
  startPlay,
  takeInPlay,
  type PlayState,
  type QuestionInPlay,
} from './roundPlay.js';
import { type GameSettings } from './settings.js';
import { type Snapshot } from './snapshot.js';
import { newTimer, timeLeft, type Timer } from './timer.js';

/** An action `applyAction` takes: any but undo, which takes the log. */
type AppliedAction = StateAction | ServerAction;

/** A team as its session started, known to the reducer by its id. */
export type Team = { id: string; name: string };

/** What the host decided by judging, awarding or correcting a score. */
type Decided = { teamId: string; points: number } & (
  | { type: 'JUDGE_ANSWER'; correct: boolean }
  | { type: 'AWARD_POINTS' | 'CORRECT_SCORE' }
);

/** A question's place in the session: its round and its place there, from 0. */
export type QuestionPlace = { round: number; question: number };

/**
 * A scoring decision, with the question it was made on, and the sequence of
 * the action that made it, which undo names it by.
 */
export type ScoringDecision = Decided & QuestionPlace & { sequence: number };

/** How far one question has got, kept after play leaves it. */
export type QuestionProgress = {
  /** Its own play, by its round type */
  play: PlayState;
  /** How play last left it: null until it has */
  left: 'COMPLETED' | 'SKIPPED' | null;
};

/** Where a question stands, as the presenter lists it. */
export type SessionQuestionStatus =
  'NOT_REACHED' | 'CURRENT' | NonNullable<QuestionProgress['left']>;

/** How a session finished: completed if every question was reached. */
export type SessionResult = 'COMPLETED' | 'ENDED_EARLY';

/**
 * Where play is, how far each question has got, and the score: the same
 * whatever is being played, but for each question's `play`.
 */
export type SessionState = {
  /** The current round and question, from 0 */
  round: number;
  question: number;
  /**
   * Every question's, by round and question, so one returned to shows what
   * the room has already seen
   */
  progress: QuestionProgress[][];
  /** The teams, in order, with their scores */
  teams: (Team & { score: number })[];
  /**
   * The whole session's scoring decisions, oldest first, without those
   * undo has voided: the last is the one it would void next
   */
  decisions: ScoringDecision[];
  /**
   * The current question's timer, waiting in full until the host starts it.
   * One for each visit: a question returned to gets a fresh one, unless its
   * round type's runs for the whole round (`arriveAt`)
   */
  timer: Timer;
  /** Whether the audience sees it: from its start until play moves on */
  timerShown: boolean;
  /** Null until it's finished, when every action is refused from then on */
  result: SessionResult | null;
};

/**
 * Play arriving at a question, from the state it leaves, if any. Its timer
 * starts afresh, hidden, unless its round type's timer covers the whole
 * round and play comes from within it, when it carries on as it was.
 */
function arriveAt(
  snapshot: Snapshot,
  place: QuestionPlace,
  from?: SessionState,
): Pick<SessionState, 'round' | 'question' | 'timer' | 'timerShown'> {
  const { round, question } = place;
  const { roundType } = questionAt(snapshot, place);
  if (from?.round === round && playTimerSpans(roundType) === 'ROUND') {
    const { timer, timerShown } = from;
    return { round, question, timer, timerShown };
  }
  return {
    round,
    question,
    timer: newTimer(playTimerMs(roundType)),
    timerShown: false,
  };
}

/** The first question, with nothing revealed, and every team on 0. */
export function initialState(snapshot: Snapshot, teams: Team[]): SessionState {
  return {
    ...arriveAt(snapshot, { round: 0, question: 0 }),
    progress: snapshot.rounds.map(({ questions }) =>
      questions.map(({ roundType }) => ({
        play: startPlay(roundType),
        left: null,
      })),
    ),
    teams: teams.map(({ id, name }) => ({ id, name, score: 0 })),
    decisions: [],
    result: null,
  };
}

function questionAt(snapshot: Snapshot, { round, question }: QuestionPlace) {
  const found = snapshot.rounds[round]?.questions[question];
  if (!found) throw new Error('The session is on no question.');
  return found;
}

/** The current question's own play so far. */
export function currentPlay(state: SessionState): PlayState {
  return state.progress[state.round]![state.question]!.play;
}

/** The question play is on, with its play so far. */
export function currentQuestion(
  snapshot: Snapshot,
  state: SessionState,
): QuestionInPlay {
  // Its play was started for it, so it's of the same round type
  return {
    ...questionAt(snapshot, state),
    play: currentPlay(state),
  } as QuestionInPlay;
}

/** Where a question stands. Once finished, play is on none. */
export function questionStatus(
  state: SessionState,
  { round, question }: QuestionPlace,
): SessionQuestionStatus {
  if (state.result === null && isCurrent(state, { round, question })) {
    return 'CURRENT';
  }
  return state.progress[round]![question]!.left ?? 'NOT_REACHED';
}

function isCurrent(state: SessionState, { round, question }: QuestionPlace) {
  return round === state.round && question === state.question;
}

/** Every question's progress, with a change to the current one's. */
function withCurrent(state: SessionState, change: Partial<QuestionProgress>) {
  return state.progress.map((questions, round) =>
    questions.map((progress, question) =>
      isCurrent(state, { round, question })
        ? { ...progress, ...change }
        : progress,
    ),
  );
}

/** Play leaving the current question for another. */
function moveTo(
  snapshot: Snapshot,
  state: SessionState,
  place: QuestionPlace,
  left: NonNullable<QuestionProgress['left']> = 'COMPLETED',
): SessionState {
  return {
    ...state,
    progress: withCurrent(state, { left }),
    ...arriveAt(snapshot, place, state),
  };
}

/** The question after the current one, in the next round at a round's end. */
function nextPlace(snapshot: Snapshot, state: SessionState): QuestionPlace {
  const { round, question } = state;
  if (question + 1 < snapshot.rounds[round]!.questions.length) {
    return { round, question: question + 1 };
  }
  // Every round in a Snapshot has a question
  if (round + 1 < snapshot.rounds.length) {
    return { round: round + 1, question: 0 };
  }
  return refuse('This is the last question.');
}

/**
 * When an action taken `at` that time takes effect: then, but for a pause
 * after an interruption, which is as of the save before it, `lastSavedAt`,
 * the time logged with the action before it. So the time that passed while
 * the presenter was away is given back.
 */
export function takesEffectAt(
  action: LoggedAction['action'],
  at: number,
  lastSavedAt: number | undefined,
): number {
  if (action.type !== 'PAUSE_AFTER_INTERRUPTION') return at;
  return lastSavedAt ?? at;
}

/**
 * The state after one action taking effect `at` that time (`takesEffectAt`),
 * with that sequence in the Action Log, or InvalidActionError if it can't
 * be. Pure: no clocks, randomness or I/O (ADR-0002).
 */
export function applyAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
  action: AppliedAction,
  at: number,
  sequence: number,
): SessionState {
  const { timer } = state;
  if (state.result !== null) refuseFinished();
  if ('teamId' in action) checkTeam(state, action.teamId);
  switch (action.type) {
    case 'NEXT_QUESTION':
      return moveTo(snapshot, state, nextPlace(snapshot, state));
    case 'SKIP_QUESTION':
      return moveTo(snapshot, state, nextPlace(snapshot, state), 'SKIPPED');
    case 'GO_TO_QUESTION': {
      const { round, question } = action;
      if (!snapshot.rounds[round]?.questions[question]) {
        refuse('No such question in this session.');
      }
      if (isCurrent(state, { round, question })) {
        refuse('Play is already on this question.');
      }
      return moveTo(snapshot, state, { round, question });
    }
    case 'FINISH': {
      const progress = withCurrent(state, { left: 'COMPLETED' });
      const everyOneReached = progress.flat().every(({ left }) => left);
      return {
        ...state,
        progress,
        // Stopped and hidden, so nothing is left counting down
        timer: newTimer(timer.durationMs),
        timerShown: false,
        result: everyOneReached ? 'COMPLETED' : 'ENDED_EARLY',
      };
    }
    case 'AWARD_POINTS':
    case 'CORRECT_SCORE':
      return { ...state, ...withDecision(state, action, sequence) };
    case 'START_TIMER':
      if (timer.startedAt !== null) refuse('The timer is already running.');
      // Play starts it, so Start only resumes it once play has (`timerShown`),
      // or on coming back to a question under way, with nothing left to
      if (
        !state.timerShown &&
        startsByPlay(state) &&
        !isUnderWay(currentQuestion(snapshot, state))
      ) {
        refuse('The timer starts by itself as play begins.');
      }
      if (timer.remainingMs === 0) refuse('The time is up. Reset the timer.');
      return {
        ...state,
        timer: { ...timer, startedAt: at },
        timerShown: true,
      };
    case 'PAUSE_TIMER': {
      if (timer.startedAt === null) refuse("The timer isn't running.");
      const remainingMs = timeLeft(timer, at);
      // Nothing is left to pause: time's up is on its way. Resetting, setting
      // or moving on at that moment is taken, and leaves no time's up
      if (remainingMs === 0) refuse('The time is up.');
      return { ...state, timer: { ...timer, remainingMs, startedAt: null } };
    }
    case 'RESET_TIMER':
      if (timer.startedAt === null && timer.remainingMs === timer.durationMs) {
        refuse('The timer is already at its full time.');
      }
      return {
        ...state,
        timer: { ...timer, remainingMs: timer.durationMs, startedAt: null },
      };
    case 'SET_TIMER':
      return {
        ...state,
        timer: {
          ...timer,
          remainingMs: action.remainingMs,
          startedAt: timer.startedAt === null ? null : at,
        },
      };
    // Its round type's play hears it too, as a wall freezes
    case 'TIME_UP':
      if (timer.startedAt === null) refuse("The timer isn't running.");
      if (timeLeft(timer, at) > 0) refuse("The time isn't up yet.");
      return {
        ...state,
        progress: withCurrent(state, {
          play: playAtTimeUp(currentPlay(state)),
        }),
        timer: { ...timer, remainingMs: 0, startedAt: null },
      };
    // Taken as of the last save before it (`takesEffectAt`)
    case 'PAUSE_AFTER_INTERRUPTION': {
      if (timer.startedAt === null) refuse("The timer isn't running.");
      const remainingMs = timeLeft(timer, at);
      // Time's up is due, and the presenter sends it as it opens
      if (remainingMs === 0) refuse('The time is up.');
      return { ...state, timer: { ...timer, remainingMs, startedAt: null } };
    }
    // The rest are the round type's own, or not, as its play says
    default: {
      const question = currentQuestion(snapshot, state);
      const { play, judged, scored, startsTimer, stopsTimer } = takeInPlay(
        question,
        action,
        settings,
        state.teams,
      );
      return {
        ...state,
        ...(judged &&
          withDecision(state, { type: 'JUDGE_ANSWER', ...judged }, sequence)),
        ...(scored && { teams: withPoints(state.teams, scored) }),
        ...(startsTimer && startedIfStopped(timer, at)),
        ...(stopsTimer && { timer: stoppedAt(timer, at) }),
        progress: withCurrent(state, { play }),
      };
    }
  }
}

/**
 * The timer started `at` that time, shown, by one of a round type's actions
 * (`startsTimer`): if it's stopped with time left, else as it is. Undo never
 * voids it, as it voids only scoring decisions.
 */
function startedIfStopped(
  timer: Timer,
  at: number,
): Pick<SessionState, 'timer' | 'timerShown'> | null {
  if (timer.startedAt !== null || timer.remainingMs === 0) return null;
  return { timer: { ...timer, startedAt: at }, timerShown: true };
}

/** The timer stopped `at` that time with what it has left, if running. */
function stoppedAt(timer: Timer, at: number): Timer {
  if (timer.startedAt === null) return timer;
  return { ...timer, remainingMs: timeLeft(timer, at), startedAt: null };
}

/** The teams, with points added to one's score. */
function withPoints(
  teams: SessionState['teams'],
  { teamId, points }: { teamId: string; points: number },
) {
  return teams.map((team) =>
    team.id === teamId ? { ...team, score: team.score + points } : team,
  );
}

/** Whether the current question's play starts its timer, with no Start. */
function startsByPlay(state: SessionState) {
  return playTimerStarts(currentPlay(state).roundType) === 'BY_PLAY';
}

function checkTeam(state: SessionState, teamId: string) {
  if (!state.teams.some((team) => team.id === teamId)) {
    refuse('No such team in this session.');
  }
}

/** What a scoring decision on the current question changes. */
function withDecision(
  state: SessionState,
  decision: Decided,
  sequence: number,
): Pick<SessionState, 'teams' | 'decisions'> {
  const { round, question } = state;
  return {
    teams: withPoints(state.teams, decision),
    decisions: [...state.decisions, { ...decision, round, question, sequence }],
  };
}

/** Refuses an undo that can't be taken now, saying why. */
export function checkUndo(
  state: SessionState,
  undo: Extract<HostAction, { type: 'UNDO' }>,
) {
  if (state.result !== null) refuseFinished();
  checkNamesLatest(state.decisions.at(-1)?.sequence, undo);
}

/**
 * Whether `action` can be taken `at` that time, as the presenter's controls
 * show.
 */
export function canTake(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
  action: HostAction,
  at: number,
): boolean {
  try {
    if (action.type === 'UNDO') checkUndo(state, action);
    // What it leads to isn't kept, so no sequence is needed
    else applyAction(snapshot, settings, state, action, at, 0);
    return true;
  } catch (error) {
    if (error instanceof InvalidActionError) return false;
    throw error;
  }
}

/**
 * What the host most likely does next, as the presenter's main button
 * offers: its round type's steps in turn, then the next question, in the next
 * round at a round's end, or finishing after the last. Null once finished,
 * or while the room plays the question itself (`waits`), as a wall's tiles.
 */
export function nextAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
): PlayAction | { type: 'NEXT_QUESTION' } | { type: 'FINISH' } | null {
  if (state.result === null && playWaits(currentPlay(state))) return null;
  const inOrder = [
    ...playSteps(currentPlay(state).roundType, state.teams),
    { type: 'NEXT_QUESTION' as const },
    { type: 'FINISH' as const },
  ];
  // None of these depends on when it's taken
  return (
    inOrder.find((action) => canTake(snapshot, settings, state, action, 0)) ??
    null
  );
}

/**
 * Every action that makes a scoring decision, which are the actions undo can
 * void: a judgement, of an answer or a wall's connection, an award or a
 * correction.
 */
const SCORING_DECISIONS: Record<
  ScoringDecision['type'] | 'JUDGE_CONNECTION',
  true
> = {
  JUDGE_ANSWER: true,
  JUDGE_CONNECTION: true,
  AWARD_POINTS: true,
  CORRECT_SCORE: true,
};

/**
 * The log's actions, each undo marking the latest scoring decision before
 * it not already voided, which it names, even from an earlier question.
 */
function withoutVoided(log: LoggedAction[]) {
  const counting: {
    action: AppliedAction;
    at: number;
    sequence: number;
    voided?: true;
  }[] = [];
  let lastSavedAt: number | undefined;
  for (const { action, at: taken, sequence } of log) {
    const at = takesEffectAt(action, taken, lastSavedAt);
    lastSavedAt = taken;
    if (action.type === 'UNDO') {
      if (counting.at(-1)?.action.type === 'FINISH') refuseFinished();
      const latest = counting.findLastIndex(
        (made) => !made.voided && made.action.type in SCORING_DECISIONS,
      );
      checkNamesLatest(counting[latest]?.sequence, action);
      counting[latest] = { ...counting[latest]!, voided: true };
    } else {
      counting.push({ action, at, sequence });
    }
  }
  return counting;
}

/**
 * A session's state: its Action Log replayed over its Snapshot, without
 * the actions undo has voided (ADR-0002).
 *
 * A voided decision leaves only what its round type's play keeps of it
 * (`voided`), as a wall's judged connection stays revealed. Voiding never
 * makes a later action invalid: undo voids the latest decision first, so no
 * later one that counts was made with it in force, what it showed the room
 * stays shown, and reveals, navigation, finishing and the timer don't depend
 * on scores or verdicts.
 * Anything that comes to depend on them, such as another round type's play
 * or milestone 4's steals, must keep this true.
 */
export function reduce(
  snapshot: Snapshot,
  settings: GameSettings,
  teams: Team[],
  log: LoggedAction[],
): SessionState {
  return withoutVoided(log).reduce(
    (state, { action, at, sequence, voided }) =>
      voided
        ? afterVoided(snapshot, state, action)
        : applyAction(snapshot, settings, state, action, at, sequence),
    initialState(snapshot, teams),
  );
}

/** The state as a voided scoring decision leaves it: as it was, but for play. */
function afterVoided(
  snapshot: Snapshot,
  state: SessionState,
  action: AppliedAction,
): SessionState {
  if (action.type === 'AWARD_POINTS' || action.type === 'CORRECT_SCORE') {
    return state;
  }
  const play = playAfterVoided(
    currentQuestion(snapshot, state),
    action as PlayAction,
  );
  return { ...state, progress: withCurrent(state, { play }) };
}
