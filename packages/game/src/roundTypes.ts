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
 * or round can be made with. Not all of them can
 * be played in a session yet (`SESSION_ROUND_TYPES`).
 */
export const SUPPORTED_ROUND_TYPES = [
  'CONNECTIONS',
  'SEQUENCES',
  'WALL',
  'MISSING_VOWELS',
] as const satisfies readonly RoundType[];

export type SupportedRoundType = (typeof SUPPORTED_ROUND_TYPES)[number];

/**
 * The round types a session can play so far: starting one leaves rounds of
 * the others out (`takeSnapshot`). Each needs its entry in `ROUND_PLAY`.
 * Missing Vowels joins with #16, and the Connecting Wall with #18.
 */
export const SESSION_ROUND_TYPES = [
  'CONNECTIONS',
  'SEQUENCES',
] as const satisfies readonly SupportedRoundType[];

export type SessionRoundType = (typeof SESSION_ROUND_TYPES)[number];

/** Whether a session plays rounds of this type yet, or leaves them out. */
export const playsInSessions = (type: RoundType): type is SessionRoundType =>
  (SESSION_ROUND_TYPES as readonly RoundType[]).includes(type);
