import { initTRPC, TRPCError } from '@trpc/server';
import { isAdmin } from '../auth/admin.js';
import { type Context } from '../context.js';

const t = initTRPC.context<Context>().create({
  sse: {
    // Subscriptions ping while nothing changes, so a proxy never closes an
    // idle one, and a screen that hears nothing for a while reconnects
    ping: { enabled: true, intervalMs: 10_000 },
    client: { reconnectAfterInactivityMs: 25_000 },
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

/** Throws UNAUTHORIZED unless someone is signed in, and narrows `ctx.user`. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'Sign in to do that.',
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/** Throws FORBIDDEN unless the signed-in user is the administrator. */
export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!isAdmin(ctx.user.email)) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Only the administrator can do that.',
    });
  }
  return next();
});
