import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  DIFFICULTIES,
  SUPPORTED_ROUND_TYPES,
  convertQuestion,
  convertsTo,
  emptyContent,
  isPlayable,
  makeCodename,
  parseDraft,
  questionContentInput,
  questionTitle,
  type RoundType,
} from 'game';
import { withFreshName } from './freshNames.js';
import { protectedProcedure, router } from './trpc.js';

/** Another author's question is as good as missing: say nothing about it. */
function notFound(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'No such question.' });
}

/** Content that isn't a draft of its question's round type, as it is now. */
function refuseWrongType(): never {
  throw new TRPCError({
    code: 'BAD_REQUEST',
    message: "That isn't content for this question's round type.",
  });
}

/** What `get` and `convert` say of a question, for the editor. */
const forEditor = {
  id: true,
  codename: true,
  roundType: true,
  difficulty: true,
  content: true,
  playable: true,
} as const;

/** A question as the editor reads it, its content typed by its round type. */
function typed<
  Question extends { id: string; roundType: RoundType; content: unknown },
>({ roundType, content, ...question }: Question) {
  // Every save passed its round type's draft schema, so this types it for
  // the editor, narrowing on the round type
  const draft = parseDraft(roundType, content);
  if (!draft) {
    throw new Error(`Question ${question.id} isn't a draft of its type.`);
  }
  return { ...question, ...draft };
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
        select: forEditor,
      });
      if (!question) notFound();
      return typed(question);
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
      const question = await ctx.prisma.question.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: { roundType: true },
      });
      if (!question) notFound();
      const draft = parseDraft(question.roundType, input.content);
      if (!draft) refuseWrongType();
      const playable = isPlayable(draft);
      // Only while it's still that type, as converting it may land between
      const saved = await ctx.prisma.question.updateMany({
        where: {
          id: input.id,
          ownerId: ctx.user.id,
          roundType: question.roundType,
        },
        data: {
          title: questionTitle(draft.roundType, draft.content),
          difficulty: input.difficulty,
          content: draft.content,
          playable,
        },
      });
      if (saved.count === 0) {
        const there = await ctx.prisma.question.count({
          where: { id: input.id, ownerId: ctx.user.id },
        });
        if (there) refuseWrongType();
        notFound();
      }
      return { playable };
    }),

  /**
   * The author's games holding a question, each once, last edited first,
   * as the editor names them before converting it.
   */
  gamesHolding: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const question = await ctx.prisma.question.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: { id: true },
      });
      if (!question) notFound();
      return ctx.prisma.game.findMany({
        where: {
          ownerId: ctx.user.id,
          rounds: { some: { entries: { some: { questionId: question.id } } } },
        },
        // Then newest first, as My Games lists them
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, name: true },
      });
    }),

  /**
   * Turns a Connections question into a Sequence, or a Sequence into
   * Connections, in place, once however often it's sent, by the engine's `convertQuestion`: it keeps its
   * id, codename, difficulty and explanation, and its title and whether
   * it's Ready are worked out again. Games holding it keep it where it is,
   * now out of place; sessions keep their own Snapshot. Other round types
   * don't convert.
   */
  convert: protectedProcedure
    .input(
      // The type it's converted from, so sending it again, as when a reply
      // is lost, can't convert it back
      z.object({ id: z.string(), from: z.enum(SUPPORTED_ROUND_TYPES) }),
    )
    .mutation(({ ctx, input }) =>
      ctx.prisma.$transaction(async (tx) => {
        // Writing to it first locks it, so a save can't land in between
        const locked = await tx.question.updateMany({
          where: { id: input.id, ownerId: ctx.user.id },
          data: { updatedAt: new Date() },
        });
        if (locked.count === 0) notFound();
        const question = await tx.question.findUniqueOrThrow({
          where: { id: input.id },
          select: forEditor,
        });
        if (question.roundType !== input.from) {
          // Converted already, as the author asked
          if (question.roundType === convertsTo(input.from)) {
            return typed(question);
          }
          refuseWrongType();
        }
        const converted = convertQuestion(typed(question));
        if (!converted) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Only Connections and Sequences questions convert.',
          });
        }
        const saved = await tx.question.update({
          where: { id: input.id },
          data: {
            roundType: converted.roundType,
            content: converted.content,
            title: questionTitle(converted.roundType, converted.content),
            playable: isPlayable(converted),
          },
          select: forEditor,
        });
        return typed(saved);
      }),
    ),
});
