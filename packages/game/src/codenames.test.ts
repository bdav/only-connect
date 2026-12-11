import { describe, expect, it } from 'vitest';
import {
  CODENAME_ADJECTIVES,
  CODENAME_ANIMALS,
  makeCodename,
} from './codenames.js';

/** Randomness that returns the given values in turn. */
function drawing(...values: number[]) {
  let next = 0;
  return () => values[next++ % values.length]!;
}

describe('makeCodename', () => {
  it('names an adjective and an animal, each capitalised', () => {
    const codename = makeCodename(drawing(0.42, 0.17));

    expect(codename).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    const [adjective, animal] = codename.split(' ');
    expect(CODENAME_ADJECTIVES).toContain(adjective);
    expect(CODENAME_ANIMALS).toContain(animal);
  });

  it('takes the adjective from the first draw and the animal from the second', () => {
    expect(makeCodename(drawing(0, 0.999999))).toBe(
      `${CODENAME_ADJECTIVES[0]} ${CODENAME_ANIMALS.at(-1)}`,
    );
    expect(makeCodename(drawing(0.999999, 0))).toBe(
      `${CODENAME_ADJECTIVES.at(-1)} ${CODENAME_ANIMALS[0]}`,
    );
  });

  it('has at least 10,000 codenames to give, with no word repeated', () => {
    expect(new Set(CODENAME_ADJECTIVES).size).toBe(CODENAME_ADJECTIVES.length);
    expect(new Set(CODENAME_ANIMALS).size).toBe(CODENAME_ANIMALS.length);
    expect(
      CODENAME_ADJECTIVES.length * CODENAME_ANIMALS.length,
    ).toBeGreaterThanOrEqual(10_000);
  });

  it('never names a frog or a toad, even within a longer word', () => {
    const words = [...CODENAME_ADJECTIVES, ...CODENAME_ANIMALS];

    expect(words.filter((word) => /frog|toad/i.test(word))).toEqual([]);
  });
});
