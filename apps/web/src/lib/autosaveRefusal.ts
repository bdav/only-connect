import { TRPCClientError } from '@trpc/client';

/**
 * Why a failed autosave of a question or game can't succeed by retrying,
 * to show the author, or null if retrying might. Being signed out, or the
 * item gone or refused, won't mend by retrying.
 */
export function autosaveRefusal(
  error: unknown,
  item: 'question' | 'game',
): string | null {
  const code = error instanceof TRPCClientError ? error.data?.code : null;
  if (code === 'UNAUTHORIZED') {
    return "You've been signed out. Sign in again in another tab, then keep editing here.";
  }
  if (code === 'NOT_FOUND' || code === 'BAD_REQUEST') {
    return `This ${item} can't be saved. Copy anything you need, then reload.`;
  }
  return null;
}
