import { ROUND_TYPES } from 'game';
import { publicProcedure, router } from './trpc.js';

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return { ok: true, roundTypes: ROUND_TYPES };
  }),
});
