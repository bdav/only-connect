import { z } from 'zod';
import { type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';
import { newTimer, timeLeft, type Timer } from './timer.js';

/** A team as its session started, known to the reducer by its id. */
export type Team = { id: string; name: string };

/** What a team was judged on the current question, and scored for it. */
export type Verdict = { teamId: string; correct: boolean; points: number };

/** What the host decided by judging, awarding or correcting a score. */
type Decided = { teamId: string; points: number } & (
  | { type: 'JUDGE_ANSWER'; correct: boolean }
  | { type: 'AWARD_POINTS' | 'CORRECT_SCORE' }
);

/** A scoring decision, with the round and question it was made on, from 0. */
export type ScoringDecision = Decided & { round: number; question: number };

/**
 * Where play is, what of the current question is revealed, and the score.
 * The explanation never is revealed: it's a note for the host.
 */
export type SessionState = {
  /** The current round and question, from 0 */
  round: number;
  question: number;
  cluesRevealed: number;
  connectionRevealed: boolean;
  /** The teams, in order, with their scores */
  teams: (Team & { score: number })[];
  /** The teams judged on the current question, in the order they were */
  verdicts: Verdict[];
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

/** Everything the host can do, checked where it arrives from outside. */
export const hostActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('REVEAL_CLUE') }),
  z.object({ type: z.literal('REVEAL_CONNECTION') }),
  z.object({ type: z.literal('HIDE_CLUE') }),
  z.object({ type: z.literal('HIDE_CONNECTION') }),
  z.object({ type: z.literal('NEXT_QUESTION') }),
  /** A team's spoken answer, judged right or wrong by the host */
  z.object({
    type: z.literal('JUDGE_ANSWER'),
    teamId: z.string().max(100),
    correct: z.boolean(),
  }),
  /** Points the host gives a team by hand, whatever has been judged */
  z.object({
    type: z.literal('AWARD_POINTS'),
    teamId: z.string().max(100),
    points: z.number().int().min(1).max(100),
  }),
  /** A score put right by hand: points added, or taken away if negative */
  z.object({
    type: z.literal('CORRECT_SCORE'),
    teamId: z.string().max(100),
    points: z
      .number()
      .int()
      .min(-100)
      .max(100)
      .refine((points) => points !== 0),
  }),
  /** Voids the latest scoring decision not already voided */
  z.object({ type: z.literal('UNDO') }),
  /** Starts the question's timer, or carries on from where it's paused */
  z.object({ type: z.literal('START_TIMER') }),
  z.object({ type: z.literal('PAUSE_TIMER') }),
  /** Stops it at its full time, to be started again */
  z.object({ type: z.literal('RESET_TIMER') }),
  /** Changes what it has left, running or not, but not its full time */
  z.object({
    type: z.literal('SET_TIMER'),
    remainingMs: z.number().int().min(1_000).max(600_000),
  }),
  /** The countdown reached nothing: sent by the presenter, not the host */
  z.object({ type: z.literal('TIME_UP') }),
]);

export type HostAction = z.infer<typeof hostActionSchema>;

/**
 * An action as the Action Log holds it, with when the server took it, in
 * milliseconds since the epoch: the only time the reducer ever sees.
 */
export type LoggedAction = { action: HostAction; at: number };

/**
 * An action whose effect follows from the state alone. Undo's doesn't: it
 * takes the Action Log, so a session's actions go through `takeAction`.
 */
export type StateAction = Exclude<HostAction, { type: 'UNDO' }>;

/** An action that can't be taken in the state it was sent in. */
export class InvalidActionError extends Error {
  override name = 'InvalidActionError';
}

function refuse(message: string): never {
  throw new InvalidActionError(message);
}

/** Refuses an undo with no scoring decision left to void. */
export function refuseUndo(): never {
  refuse('There is no scoring decision to undo.');
}

/** What starts afresh with each question. */
const freshQuestion = () => ({
  cluesRevealed: 0,
  connectionRevealed: false,
  verdicts: [],
  timer: newTimer(),
  timerShown: false,
});

/** The first question, with nothing revealed, and every team on 0. */
export function initialState(teams: Team[]): SessionState {
  return {
    round: 0,
    question: 0,
    ...freshQuestion(),
    teams: teams.map(({ id, name }) => ({ id, name, score: 0 })),
    decisions: [],
  };
}

/**
 * A right Connections answer's points, by how many clues were showing:
 * 5, 3, 2 or 1, whatever the game's structure (plan.md §7.3).
 */
function connectionsPoints(cluesShowing: number): number {
  return [0, 5, 3, 2, 1][cluesShowing] ?? 0;
}

/** The question play is on. */
export function currentQuestion(
  snapshot: Snapshot,
  state: SessionState,
): SnapshotQuestion {
  const question = snapshot.rounds[state.round]?.questions[state.question];
  if (!question) throw new Error('The session is on no question.');
  return question;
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
  const question = currentQuestion(snapshot, state);
  const { timer } = state;
  switch (action.type) {
    case 'REVEAL_CLUE':
      if (state.cluesRevealed === question.content.clues.length) {
        refuse('Every clue is already revealed.');
      }
      return { ...state, cluesRevealed: state.cluesRevealed + 1 };
    case 'REVEAL_CONNECTION':
      if (state.connectionRevealed) refuse('The connection is already out.');
      return { ...state, connectionRevealed: true };
    // Clues are revealed in order, so only the latest can be hidden again
    case 'HIDE_CLUE':
      if (state.cluesRevealed === 0) refuse('No clue is out to hide.');
      return { ...state, cluesRevealed: state.cluesRevealed - 1 };
    case 'HIDE_CONNECTION':
      if (!state.connectionRevealed) refuse("The connection isn't out.");
      return { ...state, connectionRevealed: false };
    case 'NEXT_QUESTION': {
      // Moving on to the next round comes with the rest of navigation
      const round = snapshot.rounds[state.round]!;
      if (state.question === round.questions.length - 1) {
        refuse('This is the last question in the round.');
      }
      return {
        ...state,
        question: state.question + 1,
        ...freshQuestion(),
      };
    }
    // Each team answers a question at most once, until one is right. The
    // points are fixed as it's judged, so hiding a clue later leaves them.
    // It never reveals the connection: the host does that
    case 'JUDGE_ANSWER': {
      checkTeam(state, action.teamId);
      if (state.cluesRevealed === 0) refuse('No clue is out to answer.');
      if (state.verdicts.some((verdict) => verdict.correct)) {
        refuse('A team has already answered this question right.');
      }
      if (state.verdicts.some((verdict) => verdict.teamId === action.teamId)) {
        refuse('That team has already answered this question.');
      }
      const points =
        action.correct && settings.scoring
          ? connectionsPoints(state.cluesRevealed)
          : 0;
      return {
        ...state,
        ...withDecision(state, {
          type: 'JUDGE_ANSWER',
          teamId: action.teamId,
          correct: action.correct,
          points,
        }),
        verdicts: [
          ...state.verdicts,
          { teamId: action.teamId, correct: action.correct, points },
        ],
      };
    }
    case 'AWARD_POINTS':
    case 'CORRECT_SCORE':
      checkTeam(state, action.teamId);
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
 * offers: the clues in turn, then the connection, then the next question.
 * Null when there's nothing left in the round.
 */
export function nextAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
): HostAction | null {
  const inOrder: HostAction[] = [
    { type: 'REVEAL_CLUE' },
    { type: 'REVEAL_CONNECTION' },
    { type: 'NEXT_QUESTION' },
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
 * Anything that comes to depend on them, such as milestone 4's steals,
 * must keep this true.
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
    initialState(teams),
  );
}
