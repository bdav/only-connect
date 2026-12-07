import { type Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  InvalidActionError,
  applyAction,
  gameSettingsSchema,
  hostActionSchema,
  initialState,
  takeSnapshot,
  type SessionState,
  type Snapshot,
} from 'game';
import { protectedProcedure, router } from './trpc.js';

/** Another author's session is as good as missing: say nothing about it. */
function notFound(what: 'game' | 'session'): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: `No such ${what}.` });
}

/** The parts of a stored session the reducer needs. */
function stored(session: {
  settings: Prisma.JsonValue;
  snapshot: Prisma.JsonValue;
  state: Prisma.JsonValue;
}) {
  return {
    settings: gameSettingsSchema.parse(session.settings),
    // Written only by `start` and `act`, from the engine's own types
    snapshot: session.snapshot as unknown as Snapshot,
    state: session.state as unknown as SessionState,
  };
}

/**
 * The signed-in author's own sessions. As with games, nobody, the
 * administrator included, reaches another author's here.
 */
export const sessionsRouter = router({
  /**
   * Starts a session of one of the author's games, taking a Snapshot of its
   * playable questions. Incomplete ones are left out, until Pre-flight
   * lists them first (milestone 4).
   */
  start: protectedProcedure
    .input(z.object({ gameId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const game = await ctx.prisma.game.findFirst({
        where: { id: input.gameId, ownerId: ctx.user.id },
        select: {
          id: true,
          ruleset: true,
          settings: true,
          rounds: {
            orderBy: { position: 'asc' },
            select: {
              type: true,
              entries: {
                orderBy: { position: 'asc' },
                select: {
                  question: {
                    select: {
                      id: true,
                      codename: true,
                      roundType: true,
                      content: true,
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!game) notFound('game');

      const snapshot = takeSnapshot(
        game.rounds.map((round) => ({
          type: round.type,
          questions: round.entries.map((entry) => entry.question),
        })),
      );
      if (snapshot.rounds.length === 0) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Nothing in this game is ready to play yet.',
        });
      }

      const session = await ctx.prisma.gameSession.create({
        data: {
          ownerId: ctx.user.id,
          gameId: game.id,
          ruleset: game.ruleset,
          settings: gameSettingsSchema.parse(game.settings),
          snapshot,
          state: initialState(),
        },
      });
      return { id: session.id };
    }),

  /** Everything the presenter shows: every question, and where play is. */
  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const session = await ctx.prisma.gameSession.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: {
          id: true,
          settings: true,
          snapshot: true,
          state: true,
          game: { select: { id: true, name: true } },
        },
      });
      if (!session) notFound('session');
      const { settings, snapshot, state } = stored(session);
      return {
        id: session.id,
        settings,
        gameId: session.game?.id ?? null,
        gameName: session.game?.name ?? null,
        snapshot,
        state,
      };
    }),

  /**
   * Takes one host action, if it can be taken now: appends it to the log
   * and saves the state it leads to, together. Returns that state.
   */
  act: protectedProcedure
    .input(z.object({ id: z.string(), action: hostActionSchema }))
    .mutation(({ ctx, input }) =>
      ctx.prisma.$transaction(async (tx) => {
        // Counting the action first locks the session until this one is
        // saved, so another sent at once waits, then is checked against the
        // state this one leads to
        const counted = await tx.gameSession.updateMany({
          where: { id: input.id, ownerId: ctx.user.id },
          data: { lastSequence: { increment: 1 } },
        });
        if (counted.count === 0) notFound('session');
        const session = await tx.gameSession.findUniqueOrThrow({
          where: { id: input.id },
          select: {
            settings: true,
            snapshot: true,
            state: true,
            lastSequence: true,
          },
        });
        const { settings, snapshot, state } = stored(session);

        let next: SessionState;
        try {
          next = applyAction(snapshot, settings, state, input.action);
        } catch (error) {
          if (!(error instanceof InvalidActionError)) throw error;
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }

        const { type, ...payload } = input.action;
        await tx.sessionAction.create({
          data: {
            sessionId: input.id,
            sequence: session.lastSequence,
            type,
            payload,
          },
        });
        await tx.gameSession.update({
          where: { id: input.id },
          data: { state: next },
        });
        return next;
      }),
    ),
});
