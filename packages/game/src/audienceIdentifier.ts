import { makeCodename } from './codenames.js';

/**
 * A new Audience Identifier, such as `frosty-toucan`: a codename in the
 * form its link takes. Uniqueness among unfinished sessions is the
 * caller's to check, as it needs the database.
 */
export function makeAudienceIdentifier(random: () => number): string {
  return normalizeAudienceIdentifier(makeCodename(random));
}

/**
 * An identifier as it was typed, in the form it's stored: capitals
 * ignored and spaces read as hyphens, so "Frosty Toucan" typed on a TV
 * remote finds `frosty-toucan`, and so does "Frosty - Toucan".
 */
export function normalizeAudienceIdentifier(typed: string): string {
  return typed
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '-');
}
