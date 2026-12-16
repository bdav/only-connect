import { describe, expect, it } from 'vitest';
import {
  emptyMissingVowelsContent,
  missingVowelsDraftSchema,
  missingVowelsPlayableSchema,
  proposePuzzle,
  puzzleLetters,
  puzzleProblem,
} from './missingVowels.js';

/** Randomness that draws these numbers in turn, then the last one again. */
function drawing(...numbers: number[]) {
  let next = 0;
  return () => numbers[Math.min(next++, numbers.length - 1)]!;
}

describe("a phrase's puzzle letters", () => {
  it.each([
    [
      'upper-cases it and takes out the vowels and spaces',
      'Only connect',
      'NLYCNNCT',
    ],
    ['keeps Y', 'Mystery play', 'MYSTRYPLY'],
    ['keeps digits', 'Catch 22', 'CTCH22'],
    ['takes out punctuation', "Rock 'n' roll, baby!", 'RCKNRLLBBY'],
    ['takes out hyphens and full stops', 'Jean-Luc Picard Jr.', 'JNLCPCRDJR'],
    ['folds accents', 'Crème brûlée', 'CRMBRL'],
    ['folds accented consonants', 'Façade on Señor Ñandú', 'FCDNSNRNND'],
    [
      'folds letters that have no accent to take off',
      'Øresund Łódź',
      'RSNDLDZ',
    ],
    ['reads ß as SS', 'Straße', 'STRSS'],
    ['leaves nothing of a phrase of vowels', 'A I O', ''],
    ['leaves nothing of an empty phrase', '', ''],
  ])('%s', (_, phrase, letters) => {
    expect(puzzleLetters(phrase)).toBe(letters);
  });
});

describe('a proposed puzzle', () => {
  it.each([
    [
      'groups of 1 for the lowest draws',
      [0],
      'Only connect',
      'N L Y C N N C T',
    ],
    ['groups of 5 for the highest draws', [0.999], 'Only connect', 'NLYCN NCT'],
    ['a group for each draw', [0.2, 0.5, 0], 'Only connect', 'NL YCN N C T'],
    [
      'the last group cut short at the end',
      [0.7, 0.99],
      'Only connect',
      'NLYC NNCT',
    ],
    ['nothing for a phrase of vowels', [0.5], 'A I O', ''],
  ])('spaces the letters in random groups: %s', (_, draws, phrase, puzzle) => {
    expect(proposePuzzle(phrase, drawing(...draws))).toBe(puzzle);
  });

  it('keeps every letter in order, in groups of 1 to 5', () => {
    const phrase = 'The quick brown fox jumps over the lazy dog, 1984';
    for (let seed = 0; seed < 50; seed++) {
      const puzzle = proposePuzzle(
        phrase,
        drawing((seed * 0.37) % 1, 0.9, (seed * 0.61) % 1, 0.1),
      );
      expect(puzzle.replaceAll(' ', '')).toBe(puzzleLetters(phrase));
      for (const group of puzzle.split(' ')) {
        expect(group.length).toBeGreaterThanOrEqual(1);
        expect(group.length).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe('an edited puzzle', () => {
  it.each([
    ['respaced', 'Only connect', 'NLY CNN CT'],
    ['all in one group', 'Only connect', 'NLYCNNCT'],
    ['with extra spaces', 'Only connect', ' NL  YCNNCT '],
    ['keeping Y and digits', 'Catch 22', 'CT CH2 2'],
    ['for a phrase with no letters left, and no puzzle', 'A I', ''],
  ])('is fine %s', (_, text, puzzle) => {
    expect(puzzleProblem(text, puzzle)).toBeNull();
  });

  it.each([
    ['changes a letter', 'NLY CNN CP', "aren't the phrase's letters"],
    ['drops a letter', 'NLY CNN C', 'missing letters'],
    ['is left empty', '  ', 'missing letters'],
    ['adds a letter', 'NLY CNN CTS', "letters the phrase doesn't have"],
    ['puts back a vowel', 'NLY CNN ECT', "letters the phrase doesn't have"],
    ['reorders letters', 'LNY CNN CT', 'out of order'],
    ['is in lower case', 'nly cnn ct', "aren't the phrase's letters"],
  ])('is refused when it %s, saying why', (_, puzzle, why) => {
    const problem = puzzleProblem('Only connect', puzzle);
    expect(problem).toContain(why);
    expect(problem).toContain('it must read NLYCNNCT');
  });

  it('is refused for a phrase with no letters left, saying so', () => {
    expect(puzzleProblem('A I', 'X')).toMatch(/phrase has no letters/);
  });
});

const complete = {
  category: 'Board games',
  phrases: [
    { text: 'Snakes and ladders', puzzle: 'SNK SNDL DDRS' },
    { text: 'Monopoly', puzzle: 'MN PLY' },
  ],
  explanation: '',
};

describe('a Missing Vowels draft', () => {
  it('accepts an empty question, so saving never fails for being incomplete', () => {
    expect(
      missingVowelsDraftSchema.safeParse(emptyMissingVowelsContent()).success,
    ).toBe(true);
  });

  it('accepts a puzzle that does not fit its phrase yet', () => {
    const mistyped = {
      ...complete,
      phrases: [{ text: 'Monopoly', puzzle: 'MNP' }],
    };
    expect(missingVowelsDraftSchema.safeParse(mistyped).success).toBe(true);
  });

  it('refuses a phrase with no puzzle, or more than 20 phrases', () => {
    const noPuzzle = { ...complete, phrases: [{ text: 'Monopoly' }] };
    const tooMany = {
      ...complete,
      phrases: Array.from({ length: 21 }, () => complete.phrases[1]),
    };

    expect(missingVowelsDraftSchema.safeParse(noPuzzle).success).toBe(false);
    expect(missingVowelsDraftSchema.safeParse(tooMany).success).toBe(false);
  });

  it('takes the longest phrase with its longest generated puzzle', () => {
    // ß reads as SS, so the puzzle has twice the letters, all spaced apart
    const text = 'ß'.repeat(200);
    const longest = {
      ...complete,
      phrases: [{ text, puzzle: proposePuzzle(text, () => 0) }],
    };

    expect(missingVowelsDraftSchema.safeParse(longest).success).toBe(true);
  });
});

describe('a playable Missing Vowels question', () => {
  function isPlayable(content: unknown) {
    return missingVowelsPlayableSchema.safeParse(content).success;
  }
  const withPhrases = (...phrases: { text: string; puzzle: string }[]) => ({
    ...complete,
    phrases,
  });

  it('has a category and phrases, each with its text and puzzle', () => {
    expect(isPlayable(complete)).toBe(true);
    expect(isPlayable({ ...complete, explanation: 'All by Hasbro' })).toBe(
      true,
    );
  });

  it('needs only 1 phrase', () => {
    expect(isPlayable(withPhrases(complete.phrases[1]!))).toBe(true);
  });

  it('is not playable with a blank category, or no phrases', () => {
    expect(isPlayable({ ...complete, category: ' ' })).toBe(false);
    expect(isPlayable(withPhrases())).toBe(false);
  });

  it('is not playable with a blank phrase or a blank puzzle', () => {
    expect(isPlayable(withPhrases({ text: ' ', puzzle: '' }))).toBe(false);
    expect(isPlayable(withPhrases({ text: 'Monopoly', puzzle: ' ' }))).toBe(
      false,
    );
  });

  it('is not playable while a puzzle does not fit its phrase', () => {
    expect(isPlayable(withPhrases({ text: 'Monopoly', puzzle: 'MN PL' }))).toBe(
      false,
    );
  });

  it('is not playable with a phrase that leaves no puzzle', () => {
    expect(isPlayable(withPhrases({ text: 'Aeiou', puzzle: '' }))).toBe(false);
  });
});
