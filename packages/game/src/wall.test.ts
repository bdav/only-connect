import { describe, expect, it } from 'vitest';
import {
  emptyWallContent,
  matchingClue,
  selectedGroup,
  shuffledWall,
  wallDraftSchema,
  wallPlayableSchema,
  type WallContent,
} from './wall.js';

const group = (connection: string, ...clues: string[]) => ({
  clues: clues.map((text) => ({ kind: 'text' as const, text })),
  connection,
  explanation: '',
});

const rivers = group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne');
const kings = group('Kings', 'John', 'Stephen', 'Harold', 'Alfred');
const anagrams = group('Anagrams of fruit', 'Lump', 'Cheap', 'Melon', 'Mile');
const cheeses = group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda');

const wall = (...groups: WallContent['groups']): WallContent => ({ groups });
const complete = wall(rivers, kings, anagrams, cheeses);

describe('a Connecting Wall draft', () => {
  const isDraft = (content: unknown) =>
    wallDraftSchema.safeParse(content).success;

  it('accepts an empty wall of 4 groups of 4 clues, so saving never fails for being incomplete', () => {
    const empty = emptyWallContent();

    expect(isDraft(empty)).toBe(true);
    expect(empty.groups.map((group) => group.clues.length)).toEqual([
      4, 4, 4, 4,
    ]);
  });

  it('accepts a half-written wall, and one with a clue repeated', () => {
    expect(isDraft(wall(rivers, group('', 'John', '', '', '')))).toBe(true);
    expect(isDraft(wall(rivers, rivers, anagrams, cheeses))).toBe(true);
  });

  it('refuses a 5th group, a 5th clue, or a clue that is not text', () => {
    const fiveClues = group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne', 'X');
    const picture = {
      ...rivers,
      clues: [{ kind: 'picture', renditionId: 'x' }],
    };

    expect(isDraft(wall(...complete.groups, rivers))).toBe(false);
    expect(isDraft(wall(fiveClues, kings, anagrams, cheeses))).toBe(false);
    expect(isDraft({ groups: [picture, kings, anagrams, cheeses] })).toBe(
      false,
    );
  });
});

describe('a playable Connecting Wall', () => {
  const isPlayable = (content: unknown) =>
    wallPlayableSchema.safeParse(content).success;

  it('has 4 groups of 4 clues and a connection, with or without explanations', () => {
    const explained = { ...rivers, explanation: 'All in England' };

    expect(isPlayable(complete)).toBe(true);
    expect(isPlayable(wall(explained, kings, anagrams, cheeses))).toBe(true);
  });

  it('is not playable short of a group or a clue', () => {
    const threeClues = { ...cheeses, clues: cheeses.clues.slice(1) };

    expect(isPlayable(wall(rivers, kings, anagrams))).toBe(false);
    expect(isPlayable(wall(rivers, kings, anagrams, threeClues))).toBe(false);
  });

  it('is not playable with a blank clue or a blank connection', () => {
    const blankClue = group('Cheeses', 'Brie', 'Edam', 'Feta', '  ');
    const blankConnection = { ...cheeses, connection: ' ' };

    expect(isPlayable(wall(rivers, kings, anagrams, blankClue))).toBe(false);
    expect(isPlayable(wall(rivers, kings, anagrams, blankConnection))).toBe(
      false,
    );
  });

  it.each([
    [
      'in another group',
      wall(
        rivers,
        group('Kings', 'John', 'Stephen', 'Harold', 'Trent'),
        anagrams,
        cheeses,
      ),
    ],
    [
      'in its own group',
      wall(
        group('Rivers', 'Trent', 'Trent', 'Thames', 'Tyne'),
        kings,
        anagrams,
        cheeses,
      ),
    ],
    [
      'but for capitals and the spaces around it',
      wall(
        rivers,
        kings,
        anagrams,
        group('Cheeses', 'Brie', 'Edam', 'Feta', ' TYNE '),
      ),
    ],
  ])('is not playable with a clue the same as one %s', (_, content) => {
    expect(isPlayable(content)).toBe(false);
  });

  it('may have the same connection twice, and a clue naming one', () => {
    const named = group('Rivers', 'Brie', 'Edam', 'Feta', 'Kings');

    expect(isPlayable(wall(rivers, kings, anagrams, named))).toBe(true);
  });
});

describe('the clue that matches another', () => {
  const repeated = wall(
    rivers,
    group('Kings', 'John', ' tyne', 'Harold', 'Alfred'),
    group('', '', '', '', ''),
  );

  it('is where the same text is, found from either one', () => {
    expect(matchingClue(repeated, { group: 0, clue: 3 })).toEqual({
      group: 1,
      clue: 1,
    });
    expect(matchingClue(repeated, { group: 1, clue: 1 })).toEqual({
      group: 0,
      clue: 3,
    });
  });

  it.each([
    ['a doubled space', 'New York', 'New  York'],
    ['a non-breaking space', 'New York', 'New\u00a0York'],
    ['a line break', 'New York', 'New\nYork'],
    ['how an accent is encoded', 'Caf\u00e9', 'Cafe\u0301'],
    ['a capital accented only as two characters', 'H\u0331', '\u1e96'],
    ['a zero-width space', 'Paris', 'Paris\u200b'],
    ['a word joiner or a soft hyphen', 'Paris', '\u2060Pa\u00adris'],
    ['an accent and capitals at once', 'CAFE\u0301 noir', 'caf\u00e9  NOIR '],
  ])('looks past %s, as nobody could see it', (_, one, other) => {
    const alike = wall(
      group('Rivers', one, 'Severn', 'Thames', 'Tyne'),
      kings,
      anagrams,
      group('Cheeses', 'Brie', 'Edam', 'Feta', other),
    );

    expect(matchingClue(alike, { group: 0, clue: 0 })).toEqual({
      group: 3,
      clue: 3,
    });
    expect(wallPlayableSchema.safeParse(alike).success).toBe(false);
  });

  it('is none for clues that look different', () => {
    const unlike = wall(group('Cities', 'New York', 'Newyork', 'Café', 'Cafe'));

    for (const clue of [0, 1, 2, 3]) {
      expect(matchingClue(unlike, { group: 0, clue })).toBeNull();
    }
  });

  it('is none for an emoji joined from others, which looks like none of them', () => {
    const emoji = wall(
      group('Families', '👨\u200d👩\u200d👧', '👨👩👧', 'Simpsons', 'Windsors'),
    );

    expect(matchingClue(emoji, { group: 0, clue: 0 })).toBeNull();
  });

  it('is none for a clue of its own, or a blank one among other blanks', () => {
    expect(matchingClue(repeated, { group: 0, clue: 0 })).toBeNull();
    expect(matchingClue(repeated, { group: 2, clue: 0 })).toBeNull();
  });
});

describe("a wall's shuffle", () => {
  const written = [0, 1, 2, 3].flatMap((group) =>
    [0, 1, 2, 3].map((clue) => ({ group, clue })),
  );
  const inWrittenOrder = (tiles: typeof written) =>
    [...tiles].sort((a, b) => a.group - b.group || a.clue - b.clue);

  it('lays out all 16 tiles, each once, whatever the randomness', () => {
    for (const draw of [0, 0.25, 0.5, 0.999]) {
      expect(inWrittenOrder(shuffledWall(() => draw))).toEqual(written);
    }
  });

  it('follows the randomness passed in', () => {
    // The highest draws swap each tile with itself, so nothing moves; the
    // lowest always swap with the first, so the first ends up last
    expect(shuffledWall(() => 0.999)).toEqual(written);
    expect(shuffledWall(() => 0)).toEqual([...written.slice(1), written[0]]);
  });

  it('can put any tile anywhere', () => {
    // A small seeded generator (mulberry32), so the test never varies
    let seed = 17;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
    const seen = new Set<string>();
    for (let shuffle = 0; shuffle < 500; shuffle++) {
      shuffledWall(random).forEach(({ group, clue }, place) =>
        seen.add(`${group}${clue} at ${place}`),
      );
    }

    expect(seen.size).toBe(16 * 16);
  });
});

describe('a selection of 4 tiles', () => {
  const tile = (group: number, clue: number) => ({ group, clue });

  it('is a group when all 4 are its clues, in any order', () => {
    expect(
      selectedGroup([tile(2, 3), tile(2, 0), tile(2, 2), tile(2, 1)]),
    ).toBe(2);
    expect(
      selectedGroup([tile(0, 0), tile(0, 1), tile(0, 2), tile(0, 3)]),
    ).toBe(0);
  });

  it('is no group when even one is from another', () => {
    expect(
      selectedGroup([tile(2, 0), tile(2, 1), tile(2, 2), tile(1, 3)]),
    ).toBeNull();
  });

  it('is no group short of 4 different tiles', () => {
    expect(selectedGroup([])).toBeNull();
    expect(selectedGroup([tile(2, 0), tile(2, 1), tile(2, 2)])).toBeNull();
    expect(
      selectedGroup([tile(2, 0), tile(2, 1), tile(2, 2), tile(2, 2)]),
    ).toBeNull();
  });
});
