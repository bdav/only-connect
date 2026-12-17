import { type ConnectionsContent } from './connections.js';
import { refuse } from './hostActions.js';
import { type RoundPlay, type Verdict } from './roundPlay.js';

/**
 * How far a Connections question has got. Its explanation is never
 * revealed: it's a note for the host.
 */
type ConnectionsPlay = {
  cluesRevealed: number;
  connectionRevealed: boolean;
  /** The teams judged on it, in the order they were */
  verdicts: Verdict[];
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

  start: () => ({ cluesRevealed: 0, connectionRevealed: false, verdicts: [] }),

  take({ content, play }, action, settings) {
    switch (action.type) {
      case 'REVEAL_CLUE':
        if (play.cluesRevealed === content.clues.length) {
          refuse('Every clue is already revealed.');
        }
        return { play: { ...play, cluesRevealed: play.cluesRevealed + 1 } };
      case 'REVEAL_CONNECTION':
        if (play.connectionRevealed) refuse('The connection is already out.');
        return { play: { ...play, connectionRevealed: true } };
      // Clues are revealed in order, so only the latest can be hidden again
      case 'HIDE_CLUE':
        if (play.cluesRevealed === 0) refuse('No clue is out to hide.');
        return { play: { ...play, cluesRevealed: play.cluesRevealed - 1 } };
      case 'HIDE_CONNECTION':
        if (!play.connectionRevealed) refuse("The connection isn't out.");
        return { play: { ...play, connectionRevealed: false } };
      // Each team answers a question at most once, until one is right. The
      // points are fixed as it's judged, so hiding a clue later leaves them.
      // It never reveals the connection: the host does that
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
        return refuse("That can't be done in a Connections question.");
    }
  },

  steps: [{ type: 'REVEAL_CLUE' }, { type: 'REVEAL_CONNECTION' }],

  view: ({ content, play }) => ({
    clueCount: content.clues.length,
    clues: content.clues
      .slice(0, play.cluesRevealed)
      .map((clue) => ({ kind: clue.kind, text: clue.text })),
    connection: play.connectionRevealed ? content.connection : null,
  }),
};
