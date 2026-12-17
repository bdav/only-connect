import { SCREENS_VERSION } from 'game';

/**
 * Whether something the server sent is of a shape this page's build knows.
 * Nothing else in one that isn't can be relied on.
 */
export const isReadable = (sent: { version: string }) =>
  sent.version === SCREENS_VERSION;
