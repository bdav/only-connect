import { z } from 'zod';

// The Missing Vowels text rules (docs/architecture/plan.md §6.4). Latin
// script only in Phase 1: anything else is left out of a puzzle.

/** Latin letters with no accent to take off, read as the letters they look like. */
const UNACCENTED_FOLDS: Record<string, string> = {
  Æ: 'AE',
  Œ: 'OE',
  Ø: 'O',
  Ł: 'L',
  Đ: 'D',
  Ð: 'D',
  Þ: 'TH',
};

/**
 * What's left of a phrase for its puzzle: upper-cased, accents folded (É
 * becomes E), and A, E, I, O and U, spaces and punctuation taken out. Y
 * and digits stay.
 */
export function puzzleLetters(phrase: string): string {
  return phrase
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ÆŒØŁĐÐÞ]/g, (letter) => UNACCENTED_FOLDS[letter]!)
    .replace(/[^B-DF-HJ-NP-TV-Z0-9]/g, '');
}

/**
 * A puzzle for a phrase: its letters in random groups of 1 to 5, spaced
 * apart. `random` returns a number in [0, 1), as `Math.random` does; it's
 * passed in so the engine stays free of randomness of its own.
 */
export function proposePuzzle(phrase: string, random: () => number): string {
  const letters = puzzleLetters(phrase);
  const groups: string[] = [];
  for (let at = 0; at < letters.length;) {
    const size = 1 + Math.floor(random() * 5);
    groups.push(letters.slice(at, at + size));
    at += size;
  }
  return groups.join(' ');
}

/** Whether `part` is `whole` with letters taken out, the rest in order. */
function isDropped(part: string, whole: string): boolean {
  let at = 0;
  for (const letter of whole) if (part[at] === letter) at++;
  return at === part.length;
}

const sorted = (letters: string) => [...letters].sort().join('');

/**
 * Why a puzzle, as written or edited by hand, doesn't fit its phrase, or
 * null when it does: with its spaces taken out, it must have exactly the
 * phrase's puzzle letters, in the same order. Spacing is the author's.
 */
export function puzzleProblem(phrase: string, puzzle: string): string | null {
  const expected = puzzleLetters(phrase);
  const actual = puzzle.replace(/\s/g, '');
  if (actual === expected) return null;
  if (expected === '') {
    return "The phrase has no letters left once its vowels are out, so it can't have a puzzle.";
  }
  const why =
    sorted(actual) === sorted(expected)
      ? 'Its letters are out of order'
      : isDropped(actual, expected)
        ? "It's missing letters"
        : isDropped(expected, actual)
          ? "It has letters the phrase doesn't have"
          : "Those aren't the phrase's letters";
  return `${why}: without spaces, it must read ${expected}.`;
}

/**
 * A Phrase, its text and the puzzle the audience sees for it. A puzzle can
 * have twice the text's letters (ß reads as SS), each spaced apart.
 */
const phrase = z.object({
  text: z.string().max(200),
  puzzle: z.string().max(1000),
});

/** The most phrases a Missing Vowels question can have. */
export const MAX_PHRASES = 20;

/**
 * Any Missing Vowels question as it's being written, which every save
 * passes, so autosave never fails because a question is incomplete: a
 * category and its phrases, up to 20.
 */
export const missingVowelsDraftSchema = z.object({
  category: z.string().max(500),
  phrases: z.array(phrase).max(MAX_PHRASES),
  explanation: z.string().max(2000),
});

export type MissingVowelsContent = z.infer<typeof missingVowelsDraftSchema>;

/** A question that hasn't been written yet: one empty phrase to start on. */
export function emptyMissingVowelsContent(): MissingVowelsContent {
  return {
    category: '',
    phrases: [{ text: '', puzzle: '' }],
    explanation: '',
  };
}

const filledIn = z.string().trim().min(1);

/**
 * A Missing Vowels question ready to play: a category and at least 1
 * phrase, each with its text and a puzzle that fits it. The explanation
 * is optional.
 */
export const missingVowelsPlayableSchema = missingVowelsDraftSchema.extend({
  category: filledIn,
  phrases: z
    .array(
      phrase
        .extend({ text: filledIn, puzzle: filledIn })
        .refine(({ text, puzzle }) => !puzzleProblem(text, puzzle), {
          message: "The puzzle doesn't fit its phrase.",
        }),
    )
    .min(1),
});
