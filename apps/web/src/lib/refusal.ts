import { TRPCClientError } from '@trpc/client';

/**
 * The code the server refused something with, such as NOT_FOUND. An error
 * without one isn't the server's answer: it was never reached, or its answer
 * was lost on the way, so what was asked may have happened all the same.
 */
export function refusalCode(error: unknown): string | undefined {
  return error instanceof TRPCClientError ? error.data?.code : undefined;
}

/** What to tell the host when something they asked for didn't work. */
export function refusal(error: unknown) {
  // The server says why it refused, as when signed out
  if (error instanceof TRPCClientError && refusalCode(error)) {
    return error.message;
  }
  return "Couldn't hear back from the server. Try again.";
}
