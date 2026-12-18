import { STATE_VERSION } from './storedSession.js';

/**
 * The version of the rest of what the screens are sent: the Public View, and
 * the Snapshot and settings beside the presenter's state. Raise it with every
 * change to the shape of any of them.
 */
const VIEW_VERSION = 4;

/**
 * The version of everything the server sends the two screens, sent with each
 * reply and update. The web app and the API deploy separately, so a page that
 * hears a version other than its own build's can't be sure to read what came
 * with it, and must be reloaded. It goes up with `STATE_VERSION` by itself.
 */
export const SCREENS_VERSION = `${STATE_VERSION}.${VIEW_VERSION}`;
