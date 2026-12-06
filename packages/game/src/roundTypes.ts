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
