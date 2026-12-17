import { refuse, type PlayAction } from './hostActions.js';
import { type Verdict } from './roundPlay.js';
import { type GameSettings } from './settings.js';

/**
 * A team's answer judged, for `points` with scoring on, given the verdicts
 * so far on what's being answered, a question or a Missing Vowels puzzle:
 * each team at most once, and none once one is right. Its round type checks
 * first that there's something out to answer.
 */
export function judgeOnce(
  verdicts: Verdict[],
  { teamId, correct }: Extract<PlayAction, { type: 'JUDGE_ANSWER' }>,
  points: number,
  settings: GameSettings,
  answering: 'question' | 'puzzle',
): Verdict {
  if (verdicts.some((verdict) => verdict.correct)) {
    refuse(`A team has already answered this ${answering} right.`);
  }
  if (verdicts.some((verdict) => verdict.teamId === teamId)) {
    refuse(`That team has already answered this ${answering}.`);
  }
  return { teamId, correct, points: settings.scoring ? points : 0 };
}
