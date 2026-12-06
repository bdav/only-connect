import { ROUND_TYPES } from 'game';
import { authRouter } from './auth.js';
import { invitesRouter } from './invites.js';
import { publicProcedure, router } from './trpc.js';

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return { ok: true, roundTypes: ROUND_TYPES };
  }),
  auth: authRouter,
  invites: invitesRouter,
});
