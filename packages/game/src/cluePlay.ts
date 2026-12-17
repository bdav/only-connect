import { refuse, type PlayAction } from './hostActions.js';
import { type Verdict } from './roundPlay.js';
import { type GameSettings } from './settings.js';

/**
 * The play Connections and Sequences share: clues revealed in order, and
 * each team's one spoken answer, judged by the clues showing.
 */
export type CluePlay = {
  cluesRevealed: number;
  /** The teams judged on it, in the order they were */
  verdicts: Verdict[];
};

/**
 * What one of the shared actions leads to: revealing the next clue, hiding
 * the latest, or judging an answer for the points `pointsFor` gives the
 * clues showing. Null for any other action, which the round type takes or
 * refuses itself.
 */
export function takeCluePlay<Play extends CluePlay>(
  play: Play,
  clueCount: number,
  action: PlayAction,
  settings: GameSettings,
  pointsFor: (cluesShowing: number) => number,
): { play: Play; judged?: Verdict } | null {
  switch (action.type) {
    case 'REVEAL_CLUE':
      if (play.cluesRevealed === clueCount) {
        refuse('Every clue is already revealed.');
      }
      return { play: { ...play, cluesRevealed: play.cluesRevealed + 1 } };
    // Clues are revealed in order, so only the latest can be hidden again
    case 'HIDE_CLUE':
      if (play.cluesRevealed === 0) refuse('No clue is out to hide.');
      return { play: { ...play, cluesRevealed: play.cluesRevealed - 1 } };
    // Each team answers a question at most once, until one is right. The
    // points are fixed as it's judged, so hiding a clue later leaves them.
    // It never reveals the connection or a Sequence's answer: the host does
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
    default:
      return null;
  }
}

/** The clues out so far, in order, copied field by field for the audience. */
export function revealedClues(
  clues: { kind: 'text'; text: string }[],
  cluesRevealed: number,
) {
  return clues
    .slice(0, cluesRevealed)
    .map((clue) => ({ kind: clue.kind, text: clue.text }));
}
