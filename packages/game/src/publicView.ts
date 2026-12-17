import { questionView, type QuestionView } from './roundPlay.js';
import { currentQuestion, type SessionState } from './session.js';
import { type Snapshot } from './snapshot.js';
import { type Timer } from './timer.js';

/**
 * What the audience may see of a session: where play is, what of the
 * current question the host has revealed, the timer once started, and the
 * scores. The server works it out and sends only this, so hidden clues, the
 * connection before it's out, every explanation, the scoring decisions and
 * upcoming questions never reach the audience's browser (ADR-0001). Built
 * field by field, never by copying and removing, so nothing new reaches it
 * by accident: what's here is the same whatever is being played, and the
 * question's own part is built by its round type (`ROUND_PLAY`), narrowed by
 * `roundType`.
 */
export type PublicView = QuestionView & {
  /** The current round and question, from 0 */
  round: number;
  question: number;
  questionsInRound: number;
  /** Each team's name and score, in order */
  scoreboard: { name: string; score: number }[];
  /** Null until the host starts it, then shown until the next question */
  timer: Timer | null;
};

export function publicView(
  snapshot: Snapshot,
  state: SessionState,
): PublicView {
  const round = snapshot.rounds[state.round]!;
  const { durationMs, remainingMs, startedAt } = state.timer;
  return {
    ...questionView(currentQuestion(snapshot, state)),
    round: state.round,
    question: state.question,
    questionsInRound: round.questions.length,
    scoreboard: state.teams.map(({ name, score }) => ({ name, score })),
    timer: state.timerShown ? { durationMs, remainingMs, startedAt } : null,
  };
}
