import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { isAdmin } from '../auth/admin.js';
import { USABLE_INVITE } from '../auth/invites.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import {
  type Context,
  AUTH_SESSION_COOKIE,
  AUTH_SESSION_DURATION_MS,
} from '../context.js';
import { createRateLimiter } from '../rateLimit.js';
import { publicProcedure, router } from './trpc.js';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  /** Cookie max-age in milliseconds. Express converts to seconds for Set-Cookie. */
  maxAge: AUTH_SESSION_DURATION_MS,
};

/** Starts a login session for the user, and sets its cookie. */
async function signIn(ctx: Context, userId: string) {
  const token = randomBytes(32).toString('hex');
  await ctx.prisma.authSession.create({
    data: {
      token,
      userId,
      expiresAt: new Date(Date.now() + AUTH_SESSION_DURATION_MS),
    },
  });
  ctx.setCookie?.(AUTH_SESSION_COOKIE, token, COOKIE_OPTIONS);
}

// Study Hall's limits, counted in memory for the one API process
const ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;
const allowLoginFromIp = createRateLimiter({
  limit: 30,
  windowMs: ATTEMPTS_WINDOW_MS,
});
const allowLoginForEmail = createRateLimiter({
  limit: 10,
  windowMs: ATTEMPTS_WINDOW_MS,
});
const allowRegisterFromIp = createRateLimiter({
  limit: 10,
  windowMs: ATTEMPTS_WINDOW_MS,
});

function assertWithinLimit(allowed: boolean) {
  if (!allowed) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many attempts. Please wait 15 minutes and try again.',
    });
  }
}

const INVITE_NOT_USABLE =
  'This invite link has been used, revoked or never existed.';

class InviteNotUsable extends Error {}

export const authRouter = router({
  /**
   * Registers through an unused, unrevoked invite, using it up. The one way
   * in without an invite is the administrator's own email, while it has no
   * account, so production's first administrator can register.
   */
  register: publicProcedure
    .input(
      z.object({
        inviteToken: z.string().optional(),
        email: z.email().toLowerCase(),
        password: z.string().min(8, 'Use at least 8 characters.'),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.clientIp) assertWithinLimit(allowRegisterFromIp(ctx.clientIp));

      // Before the email is looked at, so someone without a usable invite
      // can't learn who has an account
      const { inviteToken } = input;
      if (inviteToken === undefined && !isAdmin(input.email)) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Registering needs an invite link.',
        });
      }
      if (
        inviteToken !== undefined &&
        (await ctx.prisma.invite.count({
          where: { token: inviteToken, ...USABLE_INVITE },
        })) === 0
      ) {
        throw new TRPCError({ code: 'FORBIDDEN', message: INVITE_NOT_USABLE });
      }

      const passwordHash = await hashPassword(input.password);

      // Claimed again in one transaction, so two people can't both use one
      // invite: the second's claim finds it used, and its account is rolled back
      let user;
      try {
        user = await ctx.prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: { email: input.email, passwordHash },
          });
          if (inviteToken !== undefined) {
            const claimed = await tx.invite.updateMany({
              where: { token: inviteToken, ...USABLE_INVITE },
              data: { usedAt: new Date(), usedById: created.id },
            });
            if (claimed.count === 0) throw new InviteNotUsable();
          }
          return created;
        });
      } catch (error) {
        if (error instanceof InviteNotUsable) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: INVITE_NOT_USABLE,
          });
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'That email already has an account. Sign in instead.',
          });
        }
        throw error;
      }

      await signIn(ctx, user.id);
      return { user: { id: user.id, email: user.email } };
    }),

  /** Whether an invite link can still register someone, for its page. */
  inviteStatus: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ ctx, input }) => {
      const usable = await ctx.prisma.invite.count({
        where: { token: input.token, ...USABLE_INVITE },
      });
      return { usable: usable > 0 };
    }),

  login: publicProcedure
    .input(
      z.object({
        email: z.string().trim().toLowerCase(),
        password: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Every attempt counts, before its password is checked, so guesses sent
      // all at once can't get through. The address comes first, so what it's
      // refused for can't lock an email out as well
      if (ctx.clientIp) assertWithinLimit(allowLoginFromIp(ctx.clientIp));
      assertWithinLimit(allowLoginForEmail(input.email));

      const user = await ctx.prisma.user.findUnique({
        where: { email: input.email },
      });
      if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
        throw new TRPCError({
          code: 'UNAUTHORIZED',
          message: 'Wrong email or password.',
        });
      }

      // Nothing else deletes expired login sessions, so every login clears them
      await ctx.prisma.authSession.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });

      await signIn(ctx, user.id);
      return { user: { id: user.id, email: user.email } };
    }),

  me: publicProcedure.query(({ ctx }) => ({
    user: ctx.user && { ...ctx.user, isAdmin: isAdmin(ctx.user.email) },
  })),

  /** Ends this login session alone, leaving any on other devices. */
  logout: publicProcedure.mutation(async ({ ctx }) => {
    if (ctx.authSessionToken) {
      await ctx.prisma.authSession.deleteMany({
        where: { token: ctx.authSessionToken },
      });
    }
    ctx.clearCookie?.(AUTH_SESSION_COOKIE, { path: COOKIE_OPTIONS.path });
    return { ok: true };
  }),
});
