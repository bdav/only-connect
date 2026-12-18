import { type ConnectionsContent } from './connections.js';
import { revealedClues, takeCluePlay, type CluePlay } from './cluePlay.js';
import { refuse } from './hostActions.js';
import { type RoundPlay } from './roundPlay.js';

/**
 * How far a Connections question has got. Its explanation is never
 * revealed: it's a note for the host.
 */
type ConnectionsPlay = CluePlay & {
  connectionRevealed: boolean;
};

type ConnectionsView = {
  /** How many clues the question has, so the screen can show their places */
  clueCount: number;
  /** The revealed clues, in order */
  clues: ConnectionsContent['clues'];
  /** Null until it's revealed */
  connection: string | null;
};

/**
 * A right Connections answer's points, by how many clues were showing:
 * 5, 3, 2 or 1, whatever the game's structure (plan.md §7.3).
 */
function pointsFor(cluesShowing: number): number {
  return [0, 5, 3, 2, 1][cluesShowing] ?? 0;
}

/** Playing a Connections question: its clues in order, then its connection. */
export const connectionsPlay: RoundPlay<
  ConnectionsContent,
  ConnectionsPlay,
  ConnectionsView
> = {
  // The traditional 40 seconds (plan.md §7.2), whatever the game's `timers`
  // setting, as the host starts it by hand until milestone 4 (#10)
  timerMs: 40_000,
  timerSpans: 'QUESTION',
  // By hand until milestone 4's automatic timers
  timerStarts: 'BY_HAND',

  layout: null,

  start: () => ({ cluesRevealed: 0, connectionRevealed: false, verdicts: [] }),

  underWay: (play) => play.cluesRevealed > 0 || play.connectionRevealed,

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
      case 'REVEAL_CONNECTION':
        if (play.connectionRevealed) refuse('The connection is already out.');
        return { play: { ...play, connectionRevealed: true } };
      case 'HIDE_CONNECTION':
        if (!play.connectionRevealed) refuse("The connection isn't out.");
        return { play: { ...play, connectionRevealed: false } };
      // Another round type's
      default:
        return refuse("That can't be done in a Connections question.");
    }
  },

  steps: () => [{ type: 'REVEAL_CLUE' }, { type: 'REVEAL_CONNECTION' }],

  view: ({ content, play }) => ({
    clueCount: content.clues.length,
    clues: revealedClues(content.clues, play.cluesRevealed),
    connection: play.connectionRevealed ? content.connection : null,
  }),
};
