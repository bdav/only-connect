import { z } from 'zod';
import { type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';

/** A team as its session started, known to the reducer by its id. */
export type Team = { id: string; name: string };

/** What a team was judged on the current question, and scored for it. */
export type Verdict = { teamId: string; correct: boolean; points: number };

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
]);

export type HostAction = z.infer<typeof hostActionSchema>;

/** An action that can't be taken in the state it was sent in. */
export class InvalidActionError extends Error {
  override name = 'InvalidActionError';
}

function refuse(message: string): never {
  throw new InvalidActionError(message);
}

/** The first question, with nothing revealed, and every team on 0. */
export function initialState(teams: Team[]): SessionState {
  return {
    round: 0,
    question: 0,
    cluesRevealed: 0,
    connectionRevealed: false,
    teams: teams.map(({ id, name }) => ({ id, name, score: 0 })),
    verdicts: [],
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
 * The state after one action, or InvalidActionError if it can't be taken
 * now. Pure: no clocks, randomness or I/O (ADR-0002).
 */
export function applyAction(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
  action: HostAction,
): SessionState {
  const question = currentQuestion(snapshot, state);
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
        cluesRevealed: 0,
        connectionRevealed: false,
        verdicts: [],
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
        teams: withPoints(state, action.teamId, points),
        verdicts: [
          ...state.verdicts,
          { teamId: action.teamId, correct: action.correct, points },
        ],
      };
    }
    case 'AWARD_POINTS':
      checkTeam(state, action.teamId);
      return {
        ...state,
        teams: withPoints(state, action.teamId, action.points),
      };
  }
}

function checkTeam(state: SessionState, teamId: string) {
  if (!state.teams.some((team) => team.id === teamId)) {
    refuse('No such team in this session.');
  }
}

/** The teams, with `points` added to one of them. */
function withPoints(state: SessionState, teamId: string, points: number) {
  return state.teams.map((team) =>
    team.id === teamId ? { ...team, score: team.score + points } : team,
  );
}

/** Whether `action` can be taken now, as the presenter's controls show. */
export function canTake(
  snapshot: Snapshot,
  settings: GameSettings,
  state: SessionState,
  action: HostAction,
): boolean {
  try {
    applyAction(snapshot, settings, state, action);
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
  return (
    inOrder.find((action) => canTake(snapshot, settings, state, action)) ?? null
  );
}

/** A session's state: its Action Log replayed over its Snapshot. */
export function reduce(
  snapshot: Snapshot,
  settings: GameSettings,
  teams: Team[],
  actions: HostAction[],
): SessionState {
  return actions.reduce(
    (state, action) => applyAction(snapshot, settings, state, action),
    initialState(teams),
  );
}
