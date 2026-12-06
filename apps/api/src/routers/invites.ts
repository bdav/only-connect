import { randomBytes } from 'crypto';
import { z } from 'zod';
import { USABLE_INVITE } from '../auth/invites.js';
import { adminProcedure, router } from './trpc.js';

export const invitesRouter = router({
  /** Makes a single-use invite, returning the token its link carries. */
  create: adminProcedure.mutation(async ({ ctx }) => {
    const invite = await ctx.prisma.invite.create({
      data: {
        token: randomBytes(24).toString('base64url'),
        createdById: ctx.user.id,
      },
    });
    return { id: invite.id, token: invite.token };
  }),

  /** Invites nobody has used or revoked yet, newest first. */
  listUnused: adminProcedure.query(({ ctx }) =>
    ctx.prisma.invite.findMany({
      where: USABLE_INVITE,
      orderBy: { createdAt: 'desc' },
      select: { id: true, token: true, createdAt: true },
    }),
  ),

  /** Stops an unused invite working. A used one is left as it is. */
  revoke: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.invite.updateMany({
        where: { id: input.id, ...USABLE_INVITE },
        data: { revokedAt: new Date() },
      });
      return { ok: true };
    }),
});
