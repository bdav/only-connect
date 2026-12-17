import { refusalCode } from './refusal';

/**
 * How long to wait, in ms, before trying again to reach the server, after
 * this many failed retries: less and less often, but never more than 5
 * seconds, as a room may be waiting.
 */
export const retryDelay = (retries: number) =>
  Math.min(1_000 * 2 ** retries, 5_000);

/**
 * Whether to try again after this many failed retries: for as long as there's
 * no answer, as the server may just be restarting, and 3 times when it's the
 * server that failed, but never once it has refused.
 */
export function shouldRetry(retries: number, error: unknown) {
  const code = refusalCode(error);
  return !code || (code === 'INTERNAL_SERVER_ERROR' && retries < 3);
}
