import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  DIFFICULTIES,
  SUPPORTED_ROUND_TYPES,
  emptyContent,
  isPlayable,
  makeCodename,
  parseDraft,
  questionContentInput,
  questionTitle,
} from 'game';
import { withFreshName } from './freshNames.js';
import { protectedProcedure, router } from './trpc.js';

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
      const question = await withFreshName(() =>
        ctx.prisma.question.create({
          data: {
            ownerId: ctx.user.id,
            roundType: input.roundType,
            codename: makeCodename(Math.random),
            content: emptyContent(input.roundType),
          },
        }),
      );
      return { id: question.id, codename: question.codename };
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
      // Every save passed its round type's draft schema, so this types it
      // for the editor, narrowing on the round type
      const draft = parseDraft(question.roundType, question.content);
      if (!draft) {
        throw new Error(`Question ${question.id} isn't a draft of its type.`);
      }
      return { ...question, ...draft };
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
   * publishing step and nothing else to type. The content must be a draft
   * of the question's own round type. The latest save wins.
   */
  save: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        difficulty: z.enum(DIFFICULTIES).nullable(),
        content: questionContentInput,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // A question's round type never changes, so it can be read first
      const question = await ctx.prisma.question.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: { roundType: true },
      });
      if (!question) notFound();
      const draft = parseDraft(question.roundType, input.content);
      if (!draft) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: "That isn't content for this question's round type.",
        });
      }
      const playable = isPlayable(draft);
      const saved = await ctx.prisma.question.updateMany({
        where: { id: input.id, ownerId: ctx.user.id },
        data: {
          title: questionTitle(draft.roundType, draft.content),
          difficulty: input.difficulty,
          content: draft.content,
          playable,
        },
      });
      if (saved.count === 0) notFound();
      return { playable };
    }),
});
