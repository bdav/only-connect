import { z } from 'zod';
import { gameSettingsSchema, type GameSettings } from './settings.js';

/** How many teams play: one working together, or two competing (§7.3). */
const TEAM_COUNT: Record<GameSettings['competition'], number> = {
  COOPERATIVE: 1,
  COMPETITIVE: 2,
};

/** The longest a team's name can be. */
export const TEAM_NAME_MAX = 40;

/**
 * How the host sets a session's teams up as it starts: one team working
 * together or two competing, each named, and no two the same. The team
 * setup form and `sessions.start` both check it, each issue's message
 * written for the host.
 */
export const sessionTeamsSchema = z
  .object({
    competition: gameSettingsSchema.shape.competition,
    teamNames: z
      .array(
        z
          .string()
          .trim()
          .min(1, 'Name every team.')
          .max(
            TEAM_NAME_MAX,
            `Keep each name to ${TEAM_NAME_MAX} characters or fewer.`,
          ),
      )
      .min(1)
      .max(2),
  })
  .superRefine(({ competition, teamNames }, ctx) => {
    if (teamNames.length !== TEAM_COUNT[competition]) {
      ctx.addIssue({
        code: 'custom',
        path: ['teamNames'],
        message:
          competition === 'COOPERATIVE'
            ? 'A cooperative session has one team.'
            : 'A competitive session has two teams.',
      });
    }
    const distinct = new Set(teamNames.map((name) => name.toLowerCase()));
    if (distinct.size !== teamNames.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['teamNames'],
        message: 'Give each team its own name.',
      });
    }
  });

/** A session's teams as the host set them up, names trimmed. */
export type SessionTeams = z.infer<typeof sessionTeamsSchema>;
