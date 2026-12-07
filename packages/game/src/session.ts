import { z } from 'zod';
import { type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';

/**
 * Where play is, and what of the current question is revealed. The
 * explanation never is: it's a note for the host.
 */
export type SessionState = {
  /** The current round and question, from 0 */
  round: number;
  question: number;
  cluesRevealed: number;
  connectionRevealed: boolean;
};

/** Everything the host can do, checked where it arrives from outside. */
export const hostActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('REVEAL_CLUE') }),
  z.object({ type: z.literal('REVEAL_CONNECTION') }),
  z.object({ type: z.literal('HIDE_CLUE') }),
  z.object({ type: z.literal('HIDE_CONNECTION') }),
  z.object({ type: z.literal('NEXT_QUESTION') }),
]);

export type HostAction = z.infer<typeof hostActionSchema>;

/** An action that can't be taken in the state it was sent in. */
export class InvalidActionError extends Error {
  override name = 'InvalidActionError';
}

function refuse(message: string): never {
  throw new InvalidActionError(message);
}

/** The first question, with nothing revealed. */
export function initialState(): SessionState {
  return {
    round: 0,
    question: 0,
    cluesRevealed: 0,
    connectionRevealed: false,
  };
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
  // Nothing revealing reads them; scoring's rules will
  _settings: GameSettings,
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
        ...initialState(),
        round: state.round,
        question: state.question + 1,
      };
    }
  }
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
  actions: HostAction[],
): SessionState {
  return actions.reduce(
    (state, action) => applyAction(snapshot, settings, state, action),
    initialState(),
  );
}
