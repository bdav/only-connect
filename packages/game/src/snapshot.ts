import { z } from 'zod';
import { fitsRound } from './games.js';
import { ROUND_CONTENT, type QuestionContent } from './roundContent.js';
import { drawLayout, layoutSchema, type QuestionLayout } from './roundPlay.js';
import {
  SESSION_ROUND_TYPES,
  type RoundType,
  type SessionRoundType,
} from './roundTypes.js';

/**
 * A question as a session took it when it started, with its id, and how it
 * was laid out for the session if its round type is (`layout`): a union
 * keyed on its round type.
 */
export type SnapshotQuestion<T extends SessionRoundType = SessionRoundType> = {
  [Type in T]: {
    id: string;
    codename: string;
    roundType: Type;
    content: QuestionContent<Type>;
  } & QuestionLayout<Type>;
}[T];

/**
 * Every question a session plays, in its rounds and order, copied when it
 * started, so later edits never change it (ADR-0003).
 */
export type Snapshot = {
  rounds: { type: SessionRoundType; questions: SnapshotQuestion[] }[];
};

/** A question a session can take, before it's laid out: playable. */
const playableQuestionSchema = (roundType: SessionRoundType) =>
  z.object({
    id: z.string(),
    codename: z.string(),
    roundType: z.literal(roundType),
    content: ROUND_CONTENT[roundType].playableSchema,
  });

/** Passed by a question as a session took it, laid out if its type is. */
const snapshotQuestionSchema = z.union(
  SESSION_ROUND_TYPES.map((roundType) => {
    const layout = layoutSchema(roundType);
    const taken = playableQuestionSchema(roundType);
    return layout ? taken.extend({ layout }) : taken;
  }),
  // `map` can't type each round type with its own content, but they are
) as unknown as z.ZodType<SnapshotQuestion>;

/** A Snapshot as it's stored, checked as it's read. */
export const snapshotSchema: z.ZodType<Snapshot> = z.object({
  rounds: z.array(
    z.object({
      type: z.enum(SESSION_ROUND_TYPES),
      questions: z.array(snapshotQuestionSchema),
    }),
  ),
});

/**
 * The rounds of a game that a session takes, each with the questions it
 * takes: the playable ones of the round's own type. Questions not Ready are
 * left out, and so is a round left with none. With no rounds, there's
 * nothing to start. `takeSnapshot` and the game builder's Start both follow
 * it, so they always agree.
 */
export function sessionRounds<
  Question extends { roundType: RoundType; playable: boolean },
>(rounds: { type: RoundType; questions: Question[] }[]) {
  return rounds.flatMap(({ type, questions }) => {
    const taken = questions.filter(
      (question) => question.playable && fitsRound({ type }, question),
    );
    return taken.length > 0 ? [{ type, questions: taken }] : [];
  });
}

/** A question a session leaves out, and why, as the host is told. */
export type LeftOut = { codename: string } & (
  { why: 'OUT_OF_PLACE'; roundType: RoundType } | { why: 'INCOMPLETE' }
);

/**
 * The questions starting a session leaves out of the rounds it plays, by
 * `sessionRounds`' rules, each once, in game order, and why: in a round of
 * another type than theirs, or not Ready yet. Milestone 4's Pre-flight
 * will grow from it.
 */
export function sessionLeavesOut(
  rounds: {
    type: RoundType;
    questions: { codename: string; roundType: RoundType; playable: boolean }[];
  }[],
): LeftOut[] {
  const leftOut = new Map<string, LeftOut>();
  for (const round of rounds) {
    for (const { codename, roundType, playable } of round.questions) {
      if (leftOut.has(codename)) continue;
      if (!fitsRound(round, { roundType })) {
        leftOut.set(codename, { codename, why: 'OUT_OF_PLACE', roundType });
      } else if (!playable) {
        leftOut.set(codename, { codename, why: 'INCOMPLETE' });
      }
    }
  }
  return [...leftOut.values()];
}

/** A game's rounds of questions as they are now. */
export type RoundToSnapshot = {
  type: RoundType;
  questions: {
    id: string;
    codename: string;
    roundType: RoundType;
    content: unknown;
  }[];
};

/** Passed by a question a session can take, before it's laid out. */
const anyPlayableQuestionSchema = z.union(
  SESSION_ROUND_TYPES.map(playableQuestionSchema),
);

/**
 * Copies the questions a session takes from a game, in their rounds and
 * order (`sessionRounds`), each laid out if its round type is, with the
 * randomness given, as `Math.random` gives it: so a wall is shuffled once,
 * here, and kept. Pre-flight lists the ones left out before starting
 * (milestone 4).
 */
export function takeSnapshot(
  rounds: RoundToSnapshot[],
  random: () => number,
): Snapshot {
  const parsed = rounds.map(({ type, questions }) => ({
    type,
    questions: questions.map((question) => {
      const { success, data } = anyPlayableQuestionSchema.safeParse(question);
      const layout = data && drawLayout(data.roundType, random);
      const copy = layout === undefined ? data : { ...data, layout };
      return {
        roundType: question.roundType,
        playable: success,
        copy: copy as SnapshotQuestion | undefined,
      };
    }),
  }));
  return {
    rounds: sessionRounds(parsed).map(({ type, questions }) => ({
      type,
      questions: questions.flatMap(({ copy }) => copy ?? []),
    })),
  };
}
