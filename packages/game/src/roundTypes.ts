/**
 * The four round types, in the order a Classic game plays them. Display
 * names belong to the Theme, not here (docs/architecture/plan.md §12).
 */
export const ROUND_TYPES = [
  'CONNECTIONS',
  'SEQUENCES',
  'WALL',
  'MISSING_VOWELS',
] as const;

export type RoundType = (typeof ROUND_TYPES)[number];

/**
 * The round types that can be written so far, so the only ones a question
 * or round can be made with. Milestone 3 adds the others. Missing Vowels
 * can't be played in a session until #16: starting one leaves its rounds out.
 */
export const SUPPORTED_ROUND_TYPES = [
  'CONNECTIONS',
  'MISSING_VOWELS',
] as const satisfies readonly RoundType[];

export type SupportedRoundType = (typeof SUPPORTED_ROUND_TYPES)[number];

/**
 * The round types a session can play so far: starting one leaves rounds of
 * the others out (`takeSnapshot`). Missing Vowels joins with #16.
 */
export const SESSION_ROUND_TYPES = [
  'CONNECTIONS',
] as const satisfies readonly SupportedRoundType[];
