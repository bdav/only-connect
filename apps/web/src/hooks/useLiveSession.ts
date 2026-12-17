import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { isReadable } from '@/lib/isReadable';
import { refusalCode } from '@/lib/refusal';
import { retryDelay } from '@/lib/retry';
import { useServerClock, type ServerClock } from './useServerClock';

/**
 * Whether a screen is hearing its session's updates: `connecting` covers
 * the first time and every reconnection, and `closed` means none will
 * come, as the server refuses it, such as at a link naming no session, or it
 * isn't `enabled`.
 */
export type ConnectionStatus = 'connecting' | 'connected' | 'closed';

/** How long an attempt to connect may go unanswered before another. */
const ATTEMPT_MS = 15_000;

/** What every update carries, whichever screen it's for. */
type AnyUpdate = { serverTime: number; version: string };

/** One of the `sessions` router's subscriptions, as tRPC gives it. */
type Feed<Input, Update> = {
  useSubscription: (
    input: Input,
    options: { enabled?: boolean; onData: (update: Update) => void },
  ) => {
    status: 'idle' | 'connecting' | 'pending' | 'error';
    data: Update | undefined;
    error: unknown;
    /** Subscribes again, forgetting `data` */
    reset: () => void;
  };
};

/**
 * How either screen follows a live session (ADR-0001): the `latest` update it
 * can read, kept through a dropped connection, the server's clock, set by
 * every update's time, and the connection's status. The audience's is all
 * here; the presenter's is `useHostedSession`, which adds the host's actions.
 * A page following another session needs a fresh one (a `key`).
 *
 * A dropped connection is always made again, and the server then sends
 * everything as it is now. Mostly the browser does that itself, but it gives
 * up on some answers, such as a proxy's 502 while the API restarts, and may
 * wait minutes for one that never comes, so this subscribes again. It's back
 * only once an update says how the session is now. Only a refusal from the
 * server itself ends it.
 */
export function useLiveSession<Input, Update extends AnyUpdate>(
  feed: Feed<Input, Update>,
  input: Input,
  {
    enabled = true,
    onUpdate,
  }: { enabled?: boolean; onUpdate?: (update: Update) => void } = {},
): {
  latest: Update | undefined;
  clock: ServerClock;
  connectionStatus: ConnectionStatus;
  /** Connecting again, or still, after being dropped or failing at first */
  reconnecting: boolean;
  /** The last update was of a shape this page's build doesn't know */
  outdated: boolean;
} {
  const [clock, hearServerTime] = useServerClock();
  const { status, data, error, reset } = feed.useSubscription(input, {
    enabled,
    onData: (update) => {
      hearServerTime(update.serverTime);
      if (isReadable(update)) onUpdate?.(update);
    },
  });

  // Kept here, as subscribing again forgets it
  const [latest, setLatest] = useState<Update>();
  const [lastHeard, setLastHeard] = useState<Update>();
  const [outdated, setOutdated] = useState(false);
  // From when an attempt ends, having connected or failed, until the next
  // update, as only that says how the session is now
  const [dropped, setDropped] = useState(false);
  if (data && data !== lastHeard) {
    const readable = isReadable(data);
    setLastHeard(data);
    setOutdated(!readable);
    if (readable) setLatest(data);
    setDropped(false);
  }
  // The first attempt is over once it has been anything but connecting
  const [tried, setTried] = useState(false);
  if (!tried && (status !== 'connecting' || error)) setTried(true);
  if (tried && !dropped && status !== 'pending') setDropped(true);

  const refused = status === 'error' && refusalCode(error) !== undefined;
  let connectionStatus: ConnectionStatus = 'connecting';
  if (!enabled || refused) connectionStatus = 'closed';
  else if (status === 'pending' && !dropped) connectionStatus = 'connected';

  const retries = useRef(0);
  // Counts the attempts made here, so each is timed
  const [attempt, setAttempt] = useState(0);
  const subscribeAgain = useEffectEvent(reset);
  const ended = status === 'error' || status === 'idle';
  useEffect(() => {
    if (connectionStatus !== 'connecting') {
      retries.current = 0;
      return;
    }
    const waiting = setTimeout(
      () => {
        // Given up on, if it was the first
        setDropped(true);
        retries.current++;
        setAttempt((made) => made + 1);
        subscribeAgain();
      },
      ended ? retryDelay(retries.current) : ATTEMPT_MS,
    );
    return () => clearTimeout(waiting);
  }, [connectionStatus, ended, attempt]);

  return {
    latest,
    clock,
    connectionStatus,
    reconnecting: dropped && connectionStatus === 'connecting',
    outdated,
  };
}
