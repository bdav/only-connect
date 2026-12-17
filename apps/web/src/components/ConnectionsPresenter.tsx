import { EyeOff } from 'lucide-react';
import {
  type HostAction,
  type PlayAction,
  type PlayState,
  type QuestionInPlay,
  type SessionState,
  type StateAction,
} from 'game';
import { Revealable } from '@/components/Revealable';
import { type HostControls } from '@/lib/hostControls';

/**
 * A Connections question for the host: every clue and the connection, which
 * pressing shows to the room or hides again, and the explanation, which only
 * the host ever sees.
 */
export function ConnectionsToReveal({
  question,
  can,
  take,
}: HostControls & {
  question: QuestionInPlay<'CONNECTIONS'>;
}) {
  const { clues, connection, explanation } = question.content;
  const { cluesRevealed, connectionRevealed } = question.play;

  /** The press that toggles a clue: only the next one out, or the latest. */
  function clueToggle(index: number): HostAction | null {
    if (index === cluesRevealed) return { type: 'REVEAL_CLUE' };
    if (index === cluesRevealed - 1) return { type: 'HIDE_CLUE' };
    return null;
  }

  const connectionToggle: HostAction = connectionRevealed
    ? { type: 'HIDE_CONNECTION' }
    : { type: 'REVEAL_CONNECTION' };

  return (
    <>
      <ol aria-label="Clues" className="mt-6 grid gap-3 sm:grid-cols-4">
        {clues.map((clue, index) => {
          const toggle = clueToggle(index);
          return (
            <li key={index}>
              <Revealable
                revealed={index < cluesRevealed}
                label={`Clue ${index + 1}: ${clue.text}`}
                onToggle={
                  toggle && can(toggle) ? () => take(toggle) : undefined
                }
              >
                <span className="text-xs text-neutral-500">
                  Clue {index + 1}
                </span>
                <span className="text-lg font-medium">{clue.text}</span>
              </Revealable>
            </li>
          );
        })}
      </ol>

      <section aria-labelledby="connection" className="mt-3">
        <Revealable
          revealed={connectionRevealed}
          label={`Connection: ${connection}`}
          onToggle={
            can(connectionToggle) ? () => take(connectionToggle) : undefined
          }
        >
          <h2 id="connection" className="text-xs text-neutral-500">
            Connection
          </h2>
          <span className="text-lg font-semibold">{connection}</span>
        </Revealable>
      </section>

      <section
        aria-labelledby="explanation"
        className="mt-3 rounded-md bg-amber-50 p-3"
      >
        <div className="flex items-baseline gap-2 text-xs text-neutral-600">
          <h2 id="explanation">Explanation</h2>
          <span className="inline-flex items-center gap-1">
            <EyeOff className="size-3.5" aria-hidden />
            Only you see this
          </span>
        </div>
        {explanation.trim() ? (
          <p className="mt-1">{explanation}</p>
        ) : (
          <p className="mt-1 text-neutral-500">No explanation</p>
        )}
      </section>
    </>
  );
}

/** The main button's label for a step of a Connections question. */
export function ConnectionsStepLabel({
  step,
  play,
}: {
  step: PlayAction;
  play: PlayState<'CONNECTIONS'>;
}) {
  switch (step.type) {
    case 'REVEAL_CLUE':
      return `Reveal clue ${play.cluesRevealed + 1}`;
    case 'REVEAL_CONNECTION':
      return 'Reveal connection';
    // No other is one of its steps
    default:
      return null;
  }
}

/**
 * Judging a team's one answer to a Connections question right or wrong, as
 * the rules allow now, and how it was judged.
 */
export function ConnectionsJudging({
  play,
  teamId,
  can,
  take,
  outcome,
}: HostControls & {
  play: PlayState<'CONNECTIONS'>;
  teamId: string;
  /** The state an action would lead to, or null if it can't be taken now */
  outcome: (action: StateAction) => SessionState | null;
}) {
  const verdict = play.verdicts.find((v) => v.teamId === teamId);
  const judge = (correct: boolean): StateAction => ({
    type: 'JUDGE_ANSWER',
    teamId,
    correct,
  });
  // What the engine would score it, so the rules live in one place
  const points = outcome(judge(true))?.decisions.at(-1)?.points;

  return (
    <>
      <p className="min-h-5 w-full text-neutral-600">
        {verdict &&
          (verdict.correct
            ? `Right this question, +${verdict.points}`
            : 'Wrong this question')}
      </p>
      <button
        type="button"
        onClick={() => void take(judge(true))}
        disabled={!can(judge(true))}
        className="rounded-md bg-green-700 px-3 py-1.5 text-white hover:bg-green-800 disabled:opacity-40 disabled:hover:bg-green-700"
      >
        Right{points !== undefined && ` +${points}`}
      </button>
      <button
        type="button"
        onClick={() => void take(judge(false))}
        disabled={!can(judge(false))}
        className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800 disabled:opacity-40 disabled:hover:bg-red-700"
      >
        Wrong
      </button>
    </>
  );
}
