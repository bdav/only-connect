import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { SCREENS_VERSION } from 'game';
import { refusalCode } from '@/lib/refusal';
import { retryDelay } from '@/lib/retryDelay';
import { useServerClock, type ServerClock } from './useServerClock';

/**
 * Whether a screen is hearing its session's updates: `connecting` covers
 * the first time and every reconnection, and `closed` means none will
 * come, as the server refuses it, such as at a link naming no session, or it
 * isn't `enabled`.
 */
export type ConnectionStatus = 'connecting' | 'connected' | 'closed';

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
 * up on some answers, such as a proxy's 502 while the API restarts, so this
 * subscribes again. Only a refusal from the server itself ends it.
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
      if (update.version === SCREENS_VERSION) onUpdate?.(update);
    },
  });

  // Kept here, as subscribing again forgets it
  const [latest, setLatest] = useState<Update>();
  const [outdated, setOutdated] = useState(false);
  if (data) {
    const readable = data.version === SCREENS_VERSION;
    if (outdated === readable) setOutdated(!readable);
    if (readable && data !== latest) setLatest(data);
  }

  const refused = status === 'error' && refusalCode(error) !== undefined;
  const ended =
    enabled && !refused && (status === 'error' || status === 'idle');
  const connectionStatus =
    !enabled || refused
      ? 'closed'
      : status === 'pending'
        ? 'connected'
        : 'connecting';

  // Whether the first attempt is over, having connected or failed
  const [tried, setTried] = useState(false);
  if (!tried && (status !== 'connecting' || error)) setTried(true);

  const retries = useRef(0);
  const subscribeAgain = useEffectEvent(reset);
  useEffect(() => {
    if (status === 'pending') retries.current = 0;
    if (!ended) return;
    const waiting = setTimeout(() => {
      retries.current++;
      subscribeAgain();
    }, retryDelay(retries.current));
    return () => clearTimeout(waiting);
  }, [status, ended]);

  return {
    latest,
    clock,
    connectionStatus,
    reconnecting: tried && connectionStatus === 'connecting',
    outdated,
  };
}
