import { refuse } from './hostActions.js';
import { type RoundPlay, type Verdict } from './roundPlay.js';
import { type SequencesContent } from './sequences.js';

/**
 * How far a Sequence has got. Its explanation is never revealed: it's a note
 * for the host.
 */
type SequencesPlay = {
  cluesRevealed: number;
  /** Its 4th item and rule, revealed together */
  answerRevealed: boolean;
  /** The teams judged on it, in the order they were */
  verdicts: Verdict[];
};

type SequencesView = {
  /** The revealed clues, in order */
  clues: SequencesContent['clues'];
  /** Null until the answer is revealed */
  fourthItem: SequencesContent['fourthItem'] | null;
  rule: string | null;
};

/**
 * A right Sequences answer's points, by how many clues were showing: 5, 3 or
 * 2, whatever the game's structure (plan.md §7.3).
 */
function pointsFor(cluesShowing: number): number {
  return [0, 5, 3, 2][cluesShowing] ?? 0;
}

/**
 * Playing a Sequence: up to 3 clues in order, then its 4th item and rule
 * together, which the teams name before they're out.
 */
export const sequencesPlay: RoundPlay<
  SequencesContent,
  SequencesPlay,
  SequencesView
> = {
  // As Connections' (plan.md §7.2)
  timerMs: 40_000,

  start: () => ({ cluesRevealed: 0, answerRevealed: false, verdicts: [] }),

  take({ content, play }, action, settings) {
    switch (action.type) {
      case 'REVEAL_CLUE':
        if (play.cluesRevealed === content.clues.length) {
          refuse('Every clue is already revealed.');
        }
        return { play: { ...play, cluesRevealed: play.cluesRevealed + 1 } };
      // Clues are revealed in order, so only the latest can be hidden again
      case 'HIDE_CLUE':
        if (play.cluesRevealed === 0) refuse('No clue is out to hide.');
        return { play: { ...play, cluesRevealed: play.cluesRevealed - 1 } };
      case 'REVEAL_ANSWER':
        if (play.answerRevealed) refuse('The answer is already out.');
        return { play: { ...play, answerRevealed: true } };
      case 'HIDE_ANSWER':
        if (!play.answerRevealed) refuse("The answer isn't out.");
        return { play: { ...play, answerRevealed: false } };
      // As in Connections: each team at most once, until one is right, with
      // the points fixed as it's judged. It never reveals the answer
      case 'JUDGE_ANSWER': {
        const { teamId, correct } = action;
        if (play.cluesRevealed === 0) refuse('No clue is out to answer.');
        if (play.verdicts.some((verdict) => verdict.correct)) {
          refuse('A team has already answered this question right.');
        }
        if (play.verdicts.some((verdict) => verdict.teamId === teamId)) {
          refuse('That team has already answered this question.');
        }
        const points =
          correct && settings.scoring ? pointsFor(play.cluesRevealed) : 0;
        const judged = { teamId, correct, points };
        return {
          play: { ...play, verdicts: [...play.verdicts, judged] },
          judged,
        };
      }
      // Another round type's
      default:
        return refuse("That can't be done in a Sequences question.");
    }
  },

  steps: [{ type: 'REVEAL_CLUE' }, { type: 'REVEAL_ANSWER' }],

  view: ({ content, play }) => ({
    clues: content.clues
      .slice(0, play.cluesRevealed)
      .map((clue) => ({ kind: clue.kind, text: clue.text })),
    fourthItem: play.answerRevealed
      ? { kind: content.fourthItem.kind, text: content.fourthItem.text }
      : null,
    rule: play.answerRevealed ? content.rule : null,
  }),
};
