import { describe, expect, it } from 'vitest';
import { CUSTOM_DEFAULT_SETTINGS, gameSettingsSchema } from './settings.js';

describe('Custom settings', () => {
  // The defaults in docs/architecture/plan.md §7.3, setting by setting
  it('start at the casual defaults', () => {
    expect(CUSTOM_DEFAULT_SETTINGS).toEqual({
      competition: 'COOPERATIVE',
      scoring: true,
      timers: { mode: 'OFF' },
      choosingQuestions: 'IN_ORDER',
      turnTaking: 'FLEXIBLE',
      steals: false,
      wallMistakes: 'UNLIMITED',
      missingVowelsPenalties: false,
      skipping: 'ALLOWED',
    });
  });

  it('accept seconds per round type for timers', () => {
    const timed = {
      ...CUSTOM_DEFAULT_SETTINGS,
      timers: {
        mode: 'SECONDS',
        seconds: {
          CONNECTIONS: 30,
          SEQUENCES: 30,
          WALL: 120,
          MISSING_VOWELS: 90,
        },
      },
    };

    expect(gameSettingsSchema.safeParse(timed).success).toBe(true);
  });

  it('refuse a setting with no such option', () => {
    expect(
      gameSettingsSchema.safeParse({
        ...CUSTOM_DEFAULT_SETTINGS,
        skipping: 'NEVER',
      }).success,
    ).toBe(false);
  });
});
