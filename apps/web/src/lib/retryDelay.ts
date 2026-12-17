/**
 * How long to wait, in ms, before trying again to reach the server, after
 * this many failed retries: less and less often, but never more than 5
 * seconds, as a room may be waiting.
 */
export const retryDelay = (retries: number) =>
  Math.min(1_000 * 2 ** retries, 5_000);
