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
 * The round types that can be written and played so far, so the only ones
 * a question or round can be made with. Milestone 3 adds the others.
 */
export const SUPPORTED_ROUND_TYPES = [
  'CONNECTIONS',
] as const satisfies readonly RoundType[];

export type SupportedRoundType = (typeof SUPPORTED_ROUND_TYPES)[number];
