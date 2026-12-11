import { describe, expect, it } from 'vitest';
import {
  makeAudienceIdentifier,
  normalizeAudienceIdentifier,
} from './audienceIdentifier.js';
import { CODENAME_ADJECTIVES, CODENAME_ANIMALS } from './codenames.js';

/** Randomness that returns the given values in turn. */
function drawing(...values: number[]) {
  let next = 0;
  return () => values[next++ % values.length]!;
}

describe('makeAudienceIdentifier', () => {
  it('is a codename in lower case, joined by a hyphen, to go in a link', () => {
    expect(makeAudienceIdentifier(drawing(0, 0.999999))).toBe(
      `${CODENAME_ADJECTIVES[0]}-${CODENAME_ANIMALS.at(-1)}`.toLowerCase(),
    );
    expect(makeAudienceIdentifier(drawing(0.42, 0.17))).toMatch(
      /^[a-z]+-[a-z]+$/,
    );
  });
});

describe('normalizeAudienceIdentifier', () => {
  it('ignores capitals and treats spaces as hyphens, as typed on a TV', () => {
    expect(normalizeAudienceIdentifier('Disgruntled Flamingo')).toBe(
      'disgruntled-flamingo',
    );
    expect(normalizeAudienceIdentifier('  FROSTY   toucan ')).toBe(
      'frosty-toucan',
    );
  });

  it('reads hyphens with spaces around them as one hyphen', () => {
    expect(normalizeAudienceIdentifier('Frosty - Toucan')).toBe(
      'frosty-toucan',
    );
  });

  it('leaves an identifier already in its own form as it is', () => {
    expect(normalizeAudienceIdentifier('frosty-toucan')).toBe('frosty-toucan');
  });
});
