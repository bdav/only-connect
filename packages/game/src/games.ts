import { type RoundType } from './roundTypes.js';

/** What readiness needs to know of each question in a game. */
export type QuestionStatus = {
  codename: string;
  roundType: RoundType;
  playable: boolean;
};

/**
 * Whether a question belongs in a round: one of its own type. One that
 * doesn't, as after converting it, is out of place there. Mixed rounds
 * (milestone 4) will take any.
 */
export const fitsRound = (
  round: { type: RoundType },
  question: { roundType: RoundType },
) => question.roundType === round.type;

/** A game's round with its questions in order, as readiness takes it. */
export type RoundStatus = { type: RoundType; questions: QuestionStatus[] };

/** A question in a round of another type, with the type it is now. */
export type OutOfPlace = { codename: string; roundType: RoundType };

export type GameReadiness = {
  ready: boolean;
  /** No questions at all, so nothing to play */
  empty: boolean;
  /** Codenames of the questions not yet playable, each once, in game order */
  incomplete: string[];
  /**
   * The questions in a round of another type, as one converted since it
   * was added is, each once, in game order. A session leaves them out.
   */
  outOfPlace: OutOfPlace[];
};

/** Each codename once, in order. */
const eachOnce = <Item extends { codename: string }>(items: Item[]) => [
  ...new Map(items.map((item) => [item.codename, item])).values(),
];

/**
 * A game is Ready when it has questions to play and every one of them is
 * playable, in a round of its own type. Takes each round's questions in
 * order. Worked out whenever it's needed, as a question can change in the
 * bank without its games saving.
 */
export function gameReadiness(rounds: RoundStatus[]): GameReadiness {
  const questions = rounds.flatMap((round) => round.questions);
  const incomplete = [
    ...new Set(
      questions
        .filter((question) => !question.playable)
        .map((question) => question.codename),
    ),
  ];
  const outOfPlace = eachOnce(
    rounds.flatMap((round) =>
      round.questions
        .filter((question) => !fitsRound(round, question))
        .map(({ codename, roundType }) => ({ codename, roundType })),
    ),
  );
  const empty = questions.length === 0;
  return {
    ready: !empty && incomplete.length === 0 && outOfPlace.length === 0,
    empty,
    incomplete,
    outOfPlace,
  };
}
