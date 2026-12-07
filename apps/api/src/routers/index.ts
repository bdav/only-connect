import { ROUND_TYPES } from 'game';
import { authRouter } from './auth.js';
import { gamesRouter } from './games.js';
import { invitesRouter } from './invites.js';
import { questionsRouter } from './questions.js';
import { sessionsRouter } from './sessions.js';
import { publicProcedure, router } from './trpc.js';

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return { ok: true, roundTypes: ROUND_TYPES };
  }),
  auth: authRouter,
  invites: invitesRouter,
  questions: questionsRouter,
  games: gamesRouter,
  sessions: sessionsRouter,
});
