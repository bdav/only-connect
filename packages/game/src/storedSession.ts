import {
  applyAction,
  canTake,
  hostActionSchema,
  initialState,
  reduce,
  refuseUndo,
  type HostAction,
  type LoggedAction,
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
 * One from before teams is never replayed, at any version: `readState` lays
 * what it has over a fresh state. So a change that moves or renames a part,
 * rather than adding one, must carry that part over there too.
 */
const STATE_VERSION = 1;

/** A state as it's saved, with the version it was saved at. */
export type StoredState = SessionState & { version: number };

/** The Action Log's row for one action, as the API stores it. */
export type StoredAction = { type: string; payload: unknown; createdAt: Date };

/** A session as the API stores it, with its whole Action Log, in order. */
export type StoredSession = {
  snapshot: Snapshot;
  settings: GameSettings;
  /** What `storeState` last made, by this version of the engine or an older */
  state: unknown;
  log: StoredAction[];
};

function loggedActions(log: StoredAction[]): LoggedAction[] {
  return log.map(({ type, payload, createdAt }) => ({
    action: hostActionSchema.parse({ type, ...(payload as object) }),
    at: createdAt.getTime(),
  }));
}

/** A state as the API is to store it, for `readState` to read. */
export function storeState(state: SessionState): StoredState {
  return { ...state, version: STATE_VERSION };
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

  // From before teams, its log may hold actions since dropped, so it's never
  // replayed: it plays on from where it was, as nothing can have been scored
  if (older.teams.length === 0) return { ...initialState([]), ...older };
  return reduce(snapshot, settings, older.teams, loggedActions(log));
}

/**
 * The state after one action taken `at` that time, or InvalidActionError if
 * it can't be.
 */
export function takeAction(
  session: StoredSession,
  action: HostAction,
  at: number,
): SessionState {
  const { snapshot, settings, log } = session;
  const state = readState(session);
  if (action.type !== 'UNDO') {
    return applyAction(snapshot, settings, state, action, at);
  }
  // Refused without the log, which may be from before teams
  if (!canTake(snapshot, settings, state, action, at)) refuseUndo();
  // What it voids is in the log, not the state
  return reduce(snapshot, settings, state.teams, [
    ...loggedActions(log),
    { action, at },
  ]);
}
