import { TRPCClientError } from '@trpc/client';

/** What to tell the host when something they asked for didn't happen. */
export function refusal(error: unknown) {
  // The server says why it refused, as when signed out; an error with no
  // code never reached it
  if (error instanceof TRPCClientError && error.data?.code) {
    return error.message;
  }
  return "Couldn't reach the server, so nothing changed. Try again.";
}
