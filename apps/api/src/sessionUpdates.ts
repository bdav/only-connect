import { EventEmitter, on } from 'node:events';
import { type SessionState } from 'game';

/** A state, with the sequence of the last action that led to it. */
export type SequencedState = {
  state: SessionState;
  /** So a screen drops a state older than it has */
  sequence: number;
};

/**
 * What changed in a session, sent to its screens once it's saved: the
 * state an action led to, or a new Audience Identifier. Kept apart, so an
 * action's update arriving late can never bring back an old identifier.
 */
export type SessionUpdate = SequencedState | { audienceIdentifier: string };

// In memory, as the API runs as one process. More than one would need
// Postgres LISTEN/NOTIFY here instead, with nothing else changing (ADR-0001)
const relay = new EventEmitter();
// One listener per open screen, however many there are
relay.setMaxListeners(0);

/** Tells every screen following the session what it's now like. */
export function publishSessionUpdate(sessionId: string, update: SessionUpdate) {
  relay.emit(sessionId, update);
}

/**
 * A session's updates from now on, until `signal` aborts or `stop` is
 * called. Listening starts at once, before the first is asked for, so an
 * update saved while the caller reads the session isn't missed.
 */
export function listenForSessionUpdates(
  sessionId: string,
  signal: AbortSignal | undefined,
) {
  const stopped = new AbortController();
  const events = on(relay, sessionId, {
    signal: signal ? AbortSignal.any([signal, stopped.signal]) : stopped.signal,
  });
  return {
    async *[Symbol.asyncIterator](): AsyncGenerator<SessionUpdate> {
      try {
        for await (const [update] of events) yield update as SessionUpdate;
      } catch (error) {
        // Leaving, as when the screen closes, ends the updates quietly
        if (error instanceof Error && error.name === 'AbortError') return;
        throw error;
      }
    },
    stop: () => stopped.abort(),
  };
}
