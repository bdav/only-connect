import { z } from 'zod';
import {
  hostActionSchema,
  serverActionSchema,
  type HostAction,
  type LoggedAction,
  type ServerAction,
} from './hostActions.js';
import { type PlayState } from './roundPlay.js';
import {
  applyAction,
  checkUndo,
  initialState,
  reduce,
  takesEffectAt,
  type QuestionProgress,
  type SessionState,
} from './session.js';
import { type GameSettings } from './settings.js';
import { type Snapshot } from './snapshot.js';

/**
 * The version of `SessionState`'s shape. Raise it with every change to that:
 * a state saved at another version is replayed from its Action Log, the
 * record of what happened (ADR-0002). States saved before they carried a
 * version have none.
 *
 * One from before teams is never replayed, at any version:
 * `fromBeforeTeams` lays what it has over a fresh state. So a change that
 * moves or renames a part, rather than adding one, must carry that part over
 * there too.
 */
export const STATE_VERSION = 4;

/** A state as it's saved, with the version it was saved at. */
export type StoredState = SessionState & { version: number };

/** The Action Log's row for one action, as the API stores it. */
export type StoredAction = {
  sequence: number;
  type: string;
  payload: unknown;
  createdAt: Date;
};

/**
 * An action as it's logged, the host's or the server's own, or an undo from
 * before it named its decision.
 */
const loggedActionSchema = z.union([
  hostActionSchema,
  serverActionSchema,
  z.strictObject({ type: z.literal('UNDO') }),
]);

/** A session as the API stores it, with its whole Action Log, in order. */
export type StoredSession = {
  snapshot: Snapshot;
  settings: GameSettings;
  /** What `storeState` last made, by this version of the engine or an older */
  state: unknown;
  log: StoredAction[];
};

function loggedActions(log: StoredAction[]): LoggedAction[] {
  return log.map(({ sequence, type, payload, createdAt }) => ({
    action: loggedActionSchema.parse({ type, ...(payload as object) }),
    at: createdAt.getTime(),
    sequence,
  }));
}

/** A state as the API is to store it, for `readState` to read. */
export function storeState(state: SessionState): StoredState {
  return { ...state, version: STATE_VERSION };
}

/**
 * Brings a state from before teams up to date without its log, which may
 * hold actions since dropped: it plays on from where it was, as nothing can
 * have been scored. What it lacks it gains as a new session would.
 */
function fromBeforeTeams(snapshot: Snapshot, older: object): SessionState {
  const {
    // Up to version 1 these lay beside the rest. They're Connections', which
    // was all a session could play then
    cluesRevealed,
    connectionRevealed,
    verdicts,
    // At version 2 they were the current question's `play`, the only one kept
    play = {
      roundType: 'CONNECTIONS',
      cluesRevealed,
      connectionRevealed,
      verdicts,
    } as PlayState,
    ...rest
  } = older as Partial<Omit<PlayState<'CONNECTIONS'>, 'roundType'>> &
    Partial<SessionState> & { play?: PlayState };
  const state = { ...initialState(snapshot, []), ...rest };
  // Since version 3 every question's is kept
  if (rest.progress) return state;

  // Play had only moved on through its round, so it left those before, whose
  // own play is lost
  const progress = state.progress.map((questions, round) =>
    questions.map((fresh, question): QuestionProgress => {
      if (round !== state.round || question > state.question) return fresh;
      if (question === state.question) return { play, left: null };
      return { ...fresh, left: 'COMPLETED' };
    }),
  );
  return { ...state, progress };
}

/**
 * A stored session's state: as it was saved, or brought up to the current
 * version if it was saved at another. It saves nothing: the next action does.
 */
export function readState(session: StoredSession): SessionState {
  const { snapshot, settings, log } = session;
  // Its version and teams are all that a state saved at another is sure to have
  const { version, ...older } = session.state as { version?: number } & Pick<
    SessionState,
    'teams'
  >;
  if (version === STATE_VERSION) return older as SessionState;

  if (older.teams.length === 0) return fromBeforeTeams(snapshot, older);
  return reduce(snapshot, settings, older.teams, loggedActions(log));
}

/**
 * The state after one action, the host's or the server's own, taken `at`
 * that time, to be logged with that sequence, or InvalidActionError if it
 * can't be.
 */
export function takeAction(
  session: StoredSession,
  action: HostAction | ServerAction,
  at: number,
  sequence: number,
): SessionState {
  const { snapshot, settings, log } = session;
  const state = readState(session);
  if (action.type !== 'UNDO') {
    const lastSavedAt = log.at(-1)?.createdAt.getTime();
    const effective = takesEffectAt(action, at, lastSavedAt);
    return applyAction(snapshot, settings, state, action, effective, sequence);
  }
  // Refused without the log, which may be from before teams
  checkUndo(state, action);
  // What it voids is in the log, not the state
  return reduce(snapshot, settings, state.teams, [
    ...loggedActions(log),
    { action, at, sequence },
  ]);
}
