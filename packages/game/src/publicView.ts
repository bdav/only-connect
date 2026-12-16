import { type ConnectionsContent } from './connections.js';
import { currentQuestion, type SessionState } from './session.js';
import { type Snapshot } from './snapshot.js';
import { type SupportedRoundType } from './roundTypes.js';
import { type Timer } from './timer.js';

/**
 * What the audience may see of a session: where play is, what of the
 * current question the host has revealed, the timer once started, and the
 * scores. The server works it out and sends only this, so hidden clues, the
 * connection before it's out, every explanation, the scoring decisions and
 * upcoming questions never reach the audience's browser (ADR-0001). Built
 * field by field, never by copying and removing, so nothing new reaches it
 * by accident.
 */
export type PublicView = {
  /** The current round and question, from 0 */
  round: number;
  roundType: SupportedRoundType;
  question: number;
  questionsInRound: number;
  /** How many clues the question has, so the screen can show their places */
  clueCount: number;
  /** The revealed clues, in order */
  clues: ConnectionsContent['clues'];
  /** Null until it's revealed */
  connection: string | null;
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
  const { content } = currentQuestion(snapshot, state);
  return {
    round: state.round,
    roundType: round.type,
    question: state.question,
    questionsInRound: round.questions.length,
    clueCount: content.clues.length,
    clues: content.clues
      .slice(0, state.cluesRevealed)
      .map((clue) => ({ kind: clue.kind, text: clue.text })),
    connection: state.connectionRevealed ? content.connection : null,
    scoreboard: state.teams.map(({ name, score }) => ({ name, score })),
    timer: state.timerShown ? { durationMs, remainingMs, startedAt } : null,
  };
}
