import { z } from 'zod';

const seconds = z.number().int().min(5).max(600);

/**
 * A game's default settings (docs/architecture/plan.md §7.3), which the host
 * can change as a session starts. Classic's are fixed. Settable in
 * milestone 4; until then every game has the Custom defaults.
 */
export const gameSettingsSchema = z.object({
  /** One team working together, or 2 competing */
  competition: z.enum(['COOPERATIVE', 'COMPETITIVE']),
  scoring: z.boolean(),
  timers: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('OFF') }),
    z.object({ mode: z.literal('TRADITIONAL') }),
    z.object({
      mode: z.literal('SECONDS'),
      seconds: z.object({
        CONNECTIONS: seconds,
        SEQUENCES: seconds,
        WALL: seconds,
        MISSING_VOWELS: seconds,
      }),
    }),
  ]),
  choosingQuestions: z.enum(['IN_ORDER', 'SELECTION_SYMBOLS']),
  /** Flexible lets the host award any team */
  turnTaking: z.enum(['FLEXIBLE', 'ALTERNATING']),
  steals: z.boolean(),
  wallMistakes: z.enum(['UNLIMITED', 'THREE_LIVES']),
  missingVowelsPenalties: z.boolean(),
  skipping: z.enum(['ALLOWED', 'HOST_OVERRIDE']),
});

export type GameSettings = z.infer<typeof gameSettingsSchema>;

/** Casual play: a Custom game can start without opening Advanced. */
export const CUSTOM_DEFAULT_SETTINGS: GameSettings = {
  competition: 'COOPERATIVE',
  scoring: true,
  timers: { mode: 'OFF' },
  choosingQuestions: 'IN_ORDER',
  turnTaking: 'FLEXIBLE',
  steals: false,
  wallMistakes: 'UNLIMITED',
  missingVowelsPenalties: false,
  skipping: 'ALLOWED',
};

/** How many teams play: one working together, or two competing (§7.3). */
export const TEAMS_IN: Record<GameSettings['competition'], number> = {
  COOPERATIVE: 1,
  COMPETITIVE: 2,
};
