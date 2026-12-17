import { useEffect, useRef, useState } from 'react';
import { type HostAction } from 'game';
import { isReadable } from '@/lib/isReadable';
import { refusal } from '@/lib/refusal';
import { retryDelay, shouldRetry } from '@/lib/retry';
import { type RouterOutputs, trpc } from '@/lib/trpc';
import { useLiveSession } from './useLiveSession';
import { useTimeUp } from './useTimeUp';

/** A state the server has saved, with the last action's sequence. */
type SavedState = Pick<RouterOutputs['sessions']['act'], 'state' | 'sequence'>;

/**
 * Why the host's controls are paused: the server can't be reached, for now,
 * or it has been updated and this page is too old to read what it sends, or
 * it has refused to send any more, as once the host is signed out.
 */
export type PausedBy = 'RECONNECTING' | 'OUTDATED' | 'REFUSED';

/** How long to wait for an answer before taking it as lost. */
const ANSWER_MS = 10_000;

const NEVER_SENT =
  "Couldn't reach the server, so nothing changed. Try again once it's back.";

/** Fails if the answer hasn't come by then, as over a network gone quiet. */
function inTime<T>(answer: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const waiting = setTimeout(
      () => reject(new Error('No answer came.')),
      ANSWER_MS,
    );
    answer.then(resolve, reject).finally(() => clearTimeout(waiting));
  });
}

/**
 * The presenter's side of a live session: the newest state, the Audience
 * Identifier and the host's actions, starting from the session as `get`
 * read it. A page showing another session needs a fresh one (a `key`).
 *
 * Replies and updates can overtake each other, so a state is kept only if
 * its sequence is newer than the one held. An action counts only once the
 * server confirms it (ADR-0001): nothing is shown before it's saved. While
 * one is `saving`, another is ignored, not queued.
 *
 * An action with no answer, or that the server failed at, may have been saved
 * or not, so it's sent again
 * with the same key, by which the server never applies it twice, until it's
 * answered. Meanwhile the controls are `paused`, as while updates have
 * stopped.
 */
export function useHostedSession(session: RouterOutputs['sessions']['get']) {
  const { id } = session;
  const utils = trpc.useUtils();
  const act = trpc.sessions.act.useMutation();
  const [saved, setSaved] = useState<SavedState>(session);
  // It has no sequence, so beside it is the one last read with the session
  const [identifier, setIdentifier] = useState({
    newest: session.audienceIdentifier,
    read: session.audienceIdentifier,
  });
  // Whether the host's own action is being saved
  const [saving, setSaving] = useState(false);
  // The same, known at once, before `saving` renders
  const taking = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Whether an action sent is still to be answered, after one try at least
  const [unanswered, setUnanswered] = useState(false);
  // Whether the last reply was of a shape this page's build doesn't know
  const [unreadable, setUnreadable] = useState(false);
  // Whether the host's next action may be sent: once time's up is saved or
  // refused, if it's being sent, but not if that goes unanswered
  const mayAct = useRef<Promise<boolean>>(Promise.resolve(true));
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  /** Keeps a state heard only if it's newer, however late it arrives. */
  function keep({ state, sequence }: SavedState) {
    setSaved((held) => (sequence > held.sequence ? { state, sequence } : held));
  }

  function hearIdentifier(newest: string) {
    setIdentifier(({ read }) => ({ newest, read }));
  }

  // Read again, as after a failure
  if (session.sequence > saved.sequence) keep(session);
  // One that reads as it did before may have been read before a newer one
  // was heard, so only one that's changed replaces it
  const read = session.audienceIdentifier;
  if (read !== identifier.read) setIdentifier({ newest: read, read });

  const { clock, connectionStatus, reconnecting, outdated } = useLiveSession(
    trpc.sessions.updates,
    { id },
    {
      onUpdate: (update) => {
        setUnreadable(false);
        if ('state' in update) keep(update);
        if ('audienceIdentifier' in update) {
          hearIdentifier(update.audienceIdentifier);
        }
      },
    },
  );

  /**
   * Sends an action until the server answers, keeping the state it replies
   * with, or failing with why it refused. It stops once the page is left.
   */
  async function save(action: HostAction, onUnanswered?: () => void) {
    const key = crypto.randomUUID();
    for (let retries = 0; !left.current; retries++) {
      try {
        const reply = await inTime(act.mutateAsync({ id, key, action }));
        setUnanswered(false);
        setUnreadable(!isReadable(reply));
        if (isReadable(reply)) keep(reply);
        return;
      } catch (error) {
        if (!shouldRetry(retries, error)) {
          setUnanswered(false);
          throw error;
        }
        setUnanswered(true);
        onUnanswered?.();
        await new Promise((retry) => setTimeout(retry, retryDelay(retries)));
      }
    }
  }

  async function take(action: HostAction) {
    if (taking.current) return;
    taking.current = true;
    setFailure(null);
    setSaving(true);
    try {
      // After time's up, if it's on its way, so it's saved first. The host
      // isn't stopped from acting by what they didn't do, unless the server
      // can't be reached: then this is never sent, rather than queued
      if (await mayAct.current) await save(action);
      else setFailure(NEVER_SENT);
    } catch (error) {
      setFailure(refusal(error));
      void utils.sessions.get.invalidate({ id });
    } finally {
      taking.current = false;
      setSaving(false);
    }
  }

  useTimeUp(saved.state.timer, clock, saving, () => {
    let settle: (answered: boolean) => void;
    mayAct.current = new Promise((resolve) => (settle = resolve));
    return save({ type: 'TIME_UP' }, () => settle(false)).finally(() => {
      settle(true);
      mayAct.current = Promise.resolve(true);
    });
  });

  let paused: PausedBy | null = null;
  // First, as reloading the page wouldn't help until the server's back
  if (reconnecting || unanswered) paused = 'RECONNECTING';
  else if (outdated || unreadable) paused = 'OUTDATED';
  else if (connectionStatus === 'closed') paused = 'REFUSED';

  return {
    state: saved.state,
    audienceIdentifier: identifier.newest,
    /** Told a new identifier by the reply to making one */
    hearIdentifier,
    clock,
    connectionStatus,
    take,
    saving,
    /** Why nothing can be done for now, or null when it can */
    paused,
    /** Why the host's latest action didn't happen, until the next is tried */
    failure,
  };
}
