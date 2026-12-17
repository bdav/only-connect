import { type Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  CUSTOM_DEFAULT_SETTINGS,
  SUPPORTED_ROUND_TYPES,
  fitsRound,
  gameReadiness,
  type RoundType,
} from 'game';
import { atOneMoment } from './atOneMoment.js';
import { protectedProcedure, router } from './trpc.js';

/** Another author's game is as good as missing: say nothing about it. */
function notFound(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'No such game.' });
}

/** Each round's questions in order, as much of them as the builder shows. */
const roundsInOrder = {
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
            title: true,
            roundType: true,
            difficulty: true,
            playable: true,
          },
        },
      },
    },
  },
} as const;

/**
 * Where a game holds questions out of place, in rounds of another type than
 * theirs, as after converting one: how many rounds of each type hold each.
 * A save can keep each where it is, taking one of those places, but
 * never put one in a round of another type more often than that.
 */
async function outOfPlaceIn(tx: Prisma.TransactionClient, gameId: string) {
  const entries = await tx.roundEntry.findMany({
    where: { round: { gameId } },
    select: {
      questionId: true,
      round: { select: { type: true } },
      question: { select: { roundType: true } },
    },
  });
  const places = new Map<string, number>();
  const placeOf = (questionId: string, type: RoundType) =>
    `${questionId} ${type}`;
  for (const { questionId, round, question } of entries) {
    if (fitsRound(round, question)) continue;
    const place = placeOf(questionId, round.type);
    places.set(place, (places.get(place) ?? 0) + 1);
  }
  return {
    /**
     * Takes one of its places in a round of this type, saying whether
     * there was one left to take.
     */
    takePlace(questionId: string, type: RoundType) {
      const place = placeOf(questionId, type);
      const left = places.get(place) ?? 0;
      places.set(place, left - 1);
      return left > 0;
    },
  };
}

/**
 * The signed-in author's own games. As with questions, nobody, the
 * administrator included, reaches another author's here.
 */
export const gamesRouter = router({
  /** A new, empty Custom game with the Custom default settings. */
  create: protectedProcedure.mutation(async ({ ctx }) => {
    const game = await ctx.prisma.game.create({
      data: { ownerId: ctx.user.id, settings: CUSTOM_DEFAULT_SETTINGS },
    });
    return { id: game.id };
  }),

  /** The author's games for My Games, last edited first. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const games = await atOneMoment(ctx.prisma, (tx) =>
      tx.game.findMany({
        where: { ownerId: ctx.user.id },
        // Then newest first, as edits in one millisecond tie
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          name: true,
          rounds: {
            orderBy: { position: 'asc' },
            select: {
              type: true,
              entries: {
                orderBy: { position: 'asc' },
                select: {
                  question: {
                    select: { codename: true, roundType: true, playable: true },
                  },
                },
              },
            },
          },
        },
      }),
    );
    return games.map((game) => ({
      id: game.id,
      name: game.name,
      readiness: gameReadiness(
        game.rounds.map((round) => ({
          type: round.type,
          questions: round.entries.map((entry) => entry.question),
        })),
      ),
    }));
  }),

  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const game = await atOneMoment(ctx.prisma, (tx) =>
        tx.game.findFirst({
          where: { id: input.id, ownerId: ctx.user.id },
          select: { id: true, name: true, rounds: roundsInOrder },
        }),
      );
      if (!game) notFound();
      const rounds = game.rounds.map((round) => ({
        type: round.type,
        questions: round.entries.map((entry) => entry.question),
      }));
      return {
        id: game.id,
        name: game.name,
        rounds,
        readiness: gameReadiness(rounds),
      };
    }),

  /**
   * Saves the whole game, as autosave sends it: its name, and each round's
   * type and questions, in order. The latest save wins.
   */
  save: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        name: z.string().max(200),
        rounds: z
          .array(
            z.object({
              type: z.enum(SUPPORTED_ROUND_TYPES),
              // The same question can be in several rounds, but once in each
              questionIds: z
                .array(z.string())
                .max(100)
                .refine((ids) => new Set(ids).size === ids.length, {
                  message: 'A question can only be in a round once.',
                }),
            }),
          )
          .max(50),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.$transaction(async (tx) => {
        const saved = await tx.game.updateMany({
          where: { id: input.id, ownerId: ctx.user.id },
          data: { name: input.name.trim() },
        });
        if (saved.count === 0) notFound();

        // Only the author's own questions, each in a round of its type,
        // except one converted since, which can stay where it was
        const ids = [...new Set(input.rounds.flatMap((r) => r.questionIds))];
        const questions = await tx.question.findMany({
          where: { id: { in: ids }, ownerId: ctx.user.id },
          select: { id: true, roundType: true },
        });
        const typeOf = new Map(questions.map((q) => [q.id, q.roundType]));
        const outOfPlace = await outOfPlaceIn(tx, input.id);
        for (const round of input.rounds) {
          for (const questionId of round.questionIds) {
            const type = typeOf.get(questionId);
            if (!type) {
              throw new TRPCError({
                code: 'NOT_FOUND',
                message: 'No such question.',
              });
            }
            if (
              type !== round.type &&
              !outOfPlace.takePlace(questionId, round.type)
            ) {
              throw new TRPCError({
                code: 'BAD_REQUEST',
                message: 'A round only takes questions of its own type.',
              });
            }
          }
        }

        // Rounds and entries are only ever saved whole, so they're replaced
        await tx.round.deleteMany({ where: { gameId: input.id } });
        for (const [position, round] of input.rounds.entries()) {
          await tx.round.create({
            data: {
              gameId: input.id,
              position,
              type: round.type,
              entries: {
                create: round.questionIds.map((questionId, at) => ({
                  position: at,
                  questionId,
                })),
              },
            },
          });
        }
      });
    }),
});
