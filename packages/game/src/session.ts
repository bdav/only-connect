import {
  InvalidActionError,
  refuse,
  refuseUndo,
  type HostAction,
  type LoggedAction,
  type PlayAction,
  type StateAction,
} from './hostActions.js';
import {
  playSteps,
  playTimerMs,
  startPlay,
  takeInPlay,
  type PlayState,
  type QuestionInPlay,
} from './roundPlay.js';
import { type GameSettings } from './settings.js';
import { type Snapshot } from './snapshot.js';
import { newTimer, timeLeft, type Timer } from './timer.js';

/** A team as its session started, known to the reducer by its id. */
export type Team = { id: string; name: string };

/** What the host decided by judging, awarding or correcting a score. */
type Decided = { teamId: string; points: number } & (
  | { type: 'JUDGE_ANSWER'; correct: boolean }
  | { type: 'AWARD_POINTS' | 'CORRECT_SCORE' }
);

/** A scoring decision, with the round and question it was made on, from 0. */
export type ScoringDecision = Decided & { round: number; question: number };

/**
 * Where play is, how far the current question has got, and the score: the
 * same whatever is being played, but for `play`.
 */
export type SessionState = {
  /** The current round and question, from 0 */
  round: number;
  question: number;
  /** The current question's own play, by its round type */
  play: PlayState;
  /** The teams, in order, with their scores */
  teams: (Team & { score: number })[];
  /**
   * The whole session's scoring decisions, oldest first, without those
   * undo has voided: the last is the one it would void next
   */
  decisions: ScoringDecision[];
  /** The current question's timer, waiting in full until the host starts it */
  timer: Timer;
  /** Whether the audience sees it: from its start until the next question */
  timerShown: boolean;
};

/** What starts afresh with each question. */
function freshQuestion(snapshot: Snapshot, round: number, question: number) {
  const { roundType } = questionAt(snapshot, round, question);
  return {
    play: startPlay(roundType),
    timer: newTimer(playTimerMs(roundType)),
    timerShown: false,
  };
}

/** The first question, with nothing revealed, and every team on 0. */
export function initialState(snapshot: Snapshot, teams: Team[]): SessionState {
  return {
    round: 0,
    question: 0,
    ...freshQuestion(snapshot, 0, 0),
    teams: teams.map(({ id, name }) => ({ id, name, score: 0 })),
    decisions: [],
  };
}

function questionAt(snapshot: Snapshot, round: number, question: number) {
  const found = snapshot.rounds[round]?.questions[question];
  if (!found) throw new Error('The session is on no question.');
  return found;
}

/** The question play is on, with its play so far. */
export function currentQuestion(
  snapshot: Snapshot,
  state: SessionState,
): QuestionInPlay {
  const { round, question, play } = state;
  // Started for this question, so it's of the same round type
  return {
    ...questionAt(snapshot, round, question),
    play,
  } as QuestionInPlay;
}

/**
 * The state after one action taken `at` that time, or InvalidActionError if
 * it can't be. Pure: no clocks, randomness or I/O (ADR-0002).
 */
export function applyAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
  action: StateAction,
  at: number,
): SessionState {
  const { timer } = state;
  if ('teamId' in action) checkTeam(state, action.teamId);
  switch (action.type) {
    case 'NEXT_QUESTION': {
      // Moving on to the next round comes with the rest of navigation
      const round = snapshot.rounds[state.round]!;
      if (state.question === round.questions.length - 1) {
        refuse('This is the last question in the round.');
      }
      const question = state.question + 1;
      return {
        ...state,
        question,
        ...freshQuestion(snapshot, state.round, question),
      };
    }
    case 'AWARD_POINTS':
    case 'CORRECT_SCORE':
      return { ...state, ...withDecision(state, action) };
    case 'START_TIMER':
      if (timer.startedAt !== null) refuse('The timer is already running.');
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
    case 'TIME_UP':
      if (timer.startedAt === null) refuse("The timer isn't running.");
      if (timeLeft(timer, at) > 0) refuse("The time isn't up yet.");
      return { ...state, timer: { ...timer, remainingMs: 0, startedAt: null } };
    // The rest are the round type's own, or not, as its play says
    default: {
      const question = currentQuestion(snapshot, state);
      const { play, judged } = takeInPlay(question, action, settings);
      return {
        ...state,
        ...(judged && withDecision(state, { type: 'JUDGE_ANSWER', ...judged })),
        play,
      };
    }
  }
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
): Pick<SessionState, 'teams' | 'decisions'> {
  const { round, question } = state;
  return {
    teams: state.teams.map((team) =>
      team.id === decision.teamId
        ? { ...team, score: team.score + decision.points }
        : team,
    ),
    decisions: [...state.decisions, { ...decision, round, question }],
  };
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
  if (action.type === 'UNDO') return state.decisions.length > 0;
  try {
    applyAction(snapshot, settings, state, action, at);
    return true;
  } catch (error) {
    if (error instanceof InvalidActionError) return false;
    throw error;
  }
}

/**
 * What the host most likely does next, as the presenter's main button
 * offers: its round type's steps in turn, then the next question. Null when
 * there's nothing left in the round.
 */
export function nextAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
): PlayAction | { type: 'NEXT_QUESTION' } | null {
  const inOrder = [
    ...playSteps(state.play.roundType),
    { type: 'NEXT_QUESTION' as const },
  ];
  // None of these depends on when it's taken
  return (
    inOrder.find((action) => canTake(snapshot, settings, state, action, 0)) ??
    null
  );
}

/** Every kind of scoring decision, which are the actions undo can void. */
const SCORING_DECISIONS: Record<ScoringDecision['type'], true> = {
  JUDGE_ANSWER: true,
  AWARD_POINTS: true,
  CORRECT_SCORE: true,
};

/**
 * The log's actions that still count: each undo voids the latest scoring
 * decision before it not already voided, even from an earlier question.
 */
function withoutVoided(log: LoggedAction[]) {
  const counting: { action: StateAction; at: number }[] = [];
  for (const { action, at } of log) {
    if (action.type === 'UNDO') {
      const latest = counting.findLastIndex(
        (made) => made.action.type in SCORING_DECISIONS,
      );
      if (latest === -1) refuseUndo();
      counting.splice(latest, 1);
    } else {
      counting.push({ action, at });
    }
  }
  return counting;
}

/**
 * A session's state: its Action Log replayed over its Snapshot, without
 * the actions undo has voided (ADR-0002).
 *
 * Leaving those out never makes a later action invalid: undo voids the
 * latest decision first, so no later one that counts was made with it in
 * force, and reveals, navigation and the timer don't depend on scores or
 * verdicts.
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
    (state, { action, at }) =>
      applyAction(snapshot, settings, state, action, at),
    initialState(snapshot, teams),
  );
}
