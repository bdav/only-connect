/** What readiness needs to know of each question in a game. */
export type QuestionStatus = { codename: string; playable: boolean };

export type GameReadiness = {
  ready: boolean;
  /** No questions at all, so nothing to play */
  empty: boolean;
  /** Codenames of the questions not yet playable, each once, in game order */
  incomplete: string[];
};

/**
 * A game is Ready when it has questions to play and every one of them is
 * playable. Takes each round's questions in order. Worked out whenever it's
 * needed, as a question can change in the bank without its games saving.
 */
export function gameReadiness(rounds: QuestionStatus[][]): GameReadiness {
  const questions = rounds.flat();
  const incomplete = [
    ...new Set(
      questions
        .filter((question) => !question.playable)
        .map((question) => question.codename),
    ),
  ];
  const empty = questions.length === 0;
  return { ready: !empty && incomplete.length === 0, empty, incomplete };
}
