import { revealedClues, takeCluePlay, type CluePlay } from './cluePlay.js';
import { refuse } from './hostActions.js';
import { type RoundPlay } from './roundPlay.js';
import { type SequencesContent } from './sequences.js';

/**
 * How far a Sequence has got. Its explanation is never revealed: it's a note
 * for the host.
 */
type SequencesPlay = CluePlay & {
  /** Its 4th item and rule, revealed together */
  answerRevealed: boolean;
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
  timerSpans: 'QUESTION',
  timerStarts: 'BY_HAND',

  layout: null,

  start: () => ({ cluesRevealed: 0, answerRevealed: false, verdicts: [] }),

  underWay: (play) => play.cluesRevealed > 0 || play.answerRevealed,

  take({ content, play }, action, settings) {
    const shared = takeCluePlay(
      play,
      content.clues.length,
      action,
      settings,
      pointsFor,
    );
    if (shared) return shared;
    switch (action.type) {
      case 'REVEAL_ANSWER':
        if (play.answerRevealed) refuse('The answer is already out.');
        return { play: { ...play, answerRevealed: true } };
      case 'HIDE_ANSWER':
        if (!play.answerRevealed) refuse("The answer isn't out.");
        return { play: { ...play, answerRevealed: false } };
      // Another round type's
      default:
        return refuse("That can't be done in a Sequences question.");
    }
  },

  steps: () => [{ type: 'REVEAL_CLUE' }, { type: 'REVEAL_ANSWER' }],

  view: ({ content, play }) => ({
    clues: revealedClues(content.clues, play.cluesRevealed),
    fourthItem: play.answerRevealed
      ? { kind: content.fourthItem.kind, text: content.fourthItem.text }
      : null,
    rule: play.answerRevealed ? content.rule : null,
  }),
};
