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
 * Why a puzzle, as written or edited by hand, doesn't fit its answer, or
 * null when it does: with its spaces taken out, it must have exactly the
 * answer's puzzle letters, in the same order. Spacing is the author's.
 */
export function puzzleProblem(answer: string, puzzle: string): string | null {
  const expected = puzzleLetters(answer);
  const actual = puzzle.replace(/\s/g, '');
  if (actual === expected) return null;
  if (expected === '') {
    return "The answer has no letters left once its vowels are out, so it can't have a puzzle.";
  }
  const why =
    sorted(actual) === sorted(expected)
      ? 'Its letters are out of order'
      : isDropped(actual, expected)
        ? "It's missing letters"
        : isDropped(expected, actual)
          ? "It has letters the answer doesn't have"
          : "Those are not the letters of the answer's puzzle";
  return `${why}: without spaces, it must read ${expected}.`;
}
