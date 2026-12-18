import { refuse } from './hostActions.js';
import { type MissingVowelsContent } from './missingVowels.js';
import { type RoundPlay, type Verdict } from './roundPlay.js';
import { judgeOnce } from './judging.js';
import { type GameSettings } from './settings.js';

/** How far a Missing Vowels category has got. */
type MissingVowelsPlay = {
  /** How many puzzles have been shown: the latest is the current one */
  puzzlesShown: number;
  /** Whether the current puzzle's phrase is out */
  phraseRevealed: boolean;
  /** The teams judged on the current puzzle, in the order they were */
  verdicts: Verdict[];
};

type MissingVowelsView = {
  category: string;
  /** How many phrases the category has, so the screen can say "2 of 4" */
  phraseCount: number;
  /** The puzzle play is on, null until the first is shown */
  current: {
    /** Which it is, from 1 */
    number: number;
    puzzle: string;
    /** Null until it's revealed */
    phrase: string | null;
  } | null;
};

/**
 * A judged answer's points: +1 if right, and -1 if wrong only with the
 * game's Missing Vowels penalties on (plan.md §7.3).
 */
function pointsFor(correct: boolean, settings: GameSettings): number {
  if (correct) return 1;
  return settings.missingVowelsPenalties ? -1 : 0;
}

/** Playing a Missing Vowels category: its puzzles one at a time. */
export const missingVowelsPlay: RoundPlay<
  MissingVowelsContent,
  MissingVowelsPlay,
  MissingVowelsView
> = {
  // The round's 2 minutes, run across its categories as on the show
  // (plan.md §7.2)
  timerMs: 120_000,
  timerSpans: 'ROUND',
  // Showing a puzzle starts it (`NEXT_PHRASE`), so there's no Start
  timerStarts: 'BY_PLAY',

  layout: null,

  start: () => ({ puzzlesShown: 0, phraseRevealed: false, verdicts: [] }),

  underWay: (play) => play.puzzlesShown > 0,

  take({ content, play }, action, settings) {
    switch (action.type) {
      // Puzzles only go forward, revealed or not, as the room has seen them.
      // Every team answers each one afresh
      case 'NEXT_PHRASE':
        if (play.puzzlesShown === content.phrases.length) {
          refuse('This is the last phrase.');
        }
        return {
          play: {
            puzzlesShown: play.puzzlesShown + 1,
            phraseRevealed: false,
            verdicts: [],
          },
          // A puzzle on screen means the round's clock runs (plan.md §7.2)
          startsTimer: true,
        };
      case 'REVEAL_PHRASE':
        if (play.puzzlesShown === 0) refuse('No puzzle is out.');
        if (play.phraseRevealed) refuse('The phrase is already out.');
        return { play: { ...play, phraseRevealed: true } };
      case 'HIDE_PHRASE':
        if (!play.phraseRevealed) refuse("The phrase isn't out.");
        return { play: { ...play, phraseRevealed: false } };
      // Each team answers a puzzle at most once, until one is right. It never
      // reveals the phrase: the host does
      case 'JUDGE_ANSWER': {
        if (play.puzzlesShown === 0) refuse('No puzzle is out to answer.');
        const points = pointsFor(action.correct, settings);
        const judged = judgeOnce(
          play.verdicts,
          action,
          points,
          settings,
          'puzzle',
        );
        return {
          play: { ...play, verdicts: [...play.verdicts, judged] },
          judged,
        };
      }
      default:
        return refuse("That can't be done in a Missing Vowels question.");
    }
  },

  // The category opens by itself, so the first step shows puzzle 1. Revealing
  // comes first, refused until a puzzle is out and once its phrase is
  steps: () => [{ type: 'REVEAL_PHRASE' }, { type: 'NEXT_PHRASE' }],

  // Only the current puzzle: never an earlier phrase, nor a future puzzle
  view: ({ content, play }) => {
    const current = content.phrases[play.puzzlesShown - 1];
    return {
      category: content.category,
      phraseCount: content.phrases.length,
      current: current
        ? {
            number: play.puzzlesShown,
            puzzle: current.puzzle,
            phrase: play.phraseRevealed ? current.text : null,
          }
        : null,
    };
  },
};
