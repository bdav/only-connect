import { useServerClock, type ServerClock } from './useServerClock';

/**
 * Whether a screen is hearing its session's updates: `connecting` covers
 * the first time and every reconnection, and `closed` means none will
 * come, as when the server refuses it, a link naming no session, or it
 * isn't `enabled`.
 */
export type ConnectionStatus = 'connecting' | 'connected' | 'closed';

/** By tRPC's status. */
const CONNECTION_STATUSES = {
  connecting: 'connecting',
  pending: 'connected',
  error: 'closed',
  idle: 'closed',
} as const;

/** One of the `sessions` router's subscriptions, as tRPC gives it. */
type Feed<Input, Update> = {
  useSubscription: (
    input: Input,
    options: { enabled?: boolean; onData: (update: Update) => void },
  ) => { status: keyof typeof CONNECTION_STATUSES; data: Update | undefined };
};

/**
 * How either screen follows a live session (ADR-0001): its subscription's
 * `latest` update, the server's clock, set by every update's time, and the
 * connection's status. The audience's is all here; the presenter's is
 * `useHostedSession`, which adds the host's actions.
 */
export function useLiveSession<Input, Update extends { serverTime: number }>(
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
} {
  const [clock, hearServerTime] = useServerClock();
  const { status, data } = feed.useSubscription(input, {
    enabled,
    onData: (update) => {
      hearServerTime(update.serverTime);
      onUpdate?.(update);
    },
  });
  return { latest: data, clock, connectionStatus: CONNECTION_STATUSES[status] };
}
