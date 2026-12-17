import { type SessionResult } from 'game';

/** How a session stands, wherever it's listed or shown. */
export const SESSION_STATUS_LABELS: Record<
  'UNFINISHED' | SessionResult,
  string
> = {
  UNFINISHED: 'Unfinished',
  COMPLETED: 'Completed',
  ENDED_EARLY: 'Ended early',
};
