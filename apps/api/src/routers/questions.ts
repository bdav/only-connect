import { Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  DIFFICULTIES,
  SUPPORTED_ROUND_TYPES,
  connectionsDraftSchema,
  connectionsPlayableSchema,
  emptyConnectionsContent,
  makeCodename,
  questionTitle,
} from 'game';
import { protectedProcedure, router } from './trpc.js';

const CODENAME_ATTEMPTS = 10;

/** Whether creating failed because the codename was already given. */
function isTakenCodename(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** Another author's question is as good as missing: say nothing about it. */
function notFound(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'No such question.' });
}

/**
 * The signed-in author's own questions. Nobody, the administrator included,
 * reaches another author's here: every query is scoped to the owner.
 */
export const questionsRouter = router({
  /** A new, empty question with a codename of its own. */
  create: protectedProcedure
    .input(z.object({ roundType: z.enum(SUPPORTED_ROUND_TYPES) }))
    .mutation(async ({ ctx, input }) => {
      for (let attempt = 1; ; attempt++) {
        try {
          const question = await ctx.prisma.question.create({
            data: {
              ownerId: ctx.user.id,
              roundType: input.roundType,
              codename: makeCodename(Math.random),
              content: emptyConnectionsContent(),
            },
          });
          return { id: question.id, codename: question.codename };
        } catch (error) {
          if (!isTakenCodename(error) || attempt === CODENAME_ATTEMPTS) {
            throw error;
          }
        }
      }
    }),

  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const question = await ctx.prisma.question.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: {
          id: true,
          codename: true,
          roundType: true,
          difficulty: true,
          content: true,
          playable: true,
        },
      });
      if (!question) notFound();
      // Every save passed the draft schema, so this types it for the editor
      return {
        ...question,
        content: connectionsDraftSchema.parse(question.content),
      };
    }),

  /** The author's questions for My Question Bank, last edited first. */
  list: protectedProcedure.query(({ ctx }) =>
    ctx.prisma.question.findMany({
      where: { ownerId: ctx.user.id },
      // Then newest first, as edits in one millisecond tie
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        codename: true,
        title: true,
        roundType: true,
        difficulty: true,
        playable: true,
      },
    }),
  ),

  /**
   * Saves the whole draft, as autosave sends it. Any draft saves; whether
   * it's Ready, and its title, are worked out here, so there's no
   * publishing step and nothing else to type. The latest save wins.
   */
  save: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        difficulty: z.enum(DIFFICULTIES).nullable(),
        content: connectionsDraftSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const playable = connectionsPlayableSchema.safeParse(
        input.content,
      ).success;
      const saved = await ctx.prisma.question.updateMany({
        where: { id: input.id, ownerId: ctx.user.id },
        data: {
          title: questionTitle('CONNECTIONS', input.content),
          difficulty: input.difficulty,
          content: input.content,
          playable,
        },
      });
      if (saved.count === 0) notFound();
      return { playable };
    }),
});
