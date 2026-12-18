import { EyeOff } from 'lucide-react';
import {
  type HostAction,
  type SessionState,
  type StateAction,
  type Verdict,
} from 'game';
import { Revealable } from '@/components/Revealable';
import { type HostControls } from '@/lib/hostControls';

// The parts of the presenter's question that Connections and Sequences share

/**
 * A question's clues for the host, every one shown and marked by whether the
 * room has seen it. Only the next one out, or the latest, can be pressed, as
 * clues go out in order.
 */
export function CluesToReveal({
  clues,
  cluesRevealed,
  can,
  take,
  className,
}: HostControls & {
  clues: { text: string }[];
  cluesRevealed: number;
  className: string;
}) {
  function clueToggle(index: number): HostAction | null {
    if (index === cluesRevealed) return { type: 'REVEAL_CLUE' };
    if (index === cluesRevealed - 1) return { type: 'HIDE_CLUE' };
    return null;
  }

  return (
    <ol aria-label="Clues" className={className}>
      {clues.map((clue, index) => {
        const toggle = clueToggle(index);
        return (
          <li key={index}>
            <Revealable
              revealed={index < cluesRevealed}
              label={`Clue ${index + 1}: ${clue.text}`}
              onToggle={toggle && can(toggle) ? () => take(toggle) : undefined}
            >
              <span className="text-xs text-neutral-500">Clue {index + 1}</span>
              <span className="text-lg font-medium">{clue.text}</span>
            </Revealable>
          </li>
        );
      })}
    </ol>
  );
}

/** A question's explanation: the host's own note, never revealed. */
export function HostExplanation({ explanation }: { explanation: string }) {
  return (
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
  );
}

/**
 * Judging a team's one answer right or wrong, as the rules allow now, and
 * how it was judged, given the verdicts so far on what's being answered: the
 * question, a Missing Vowels puzzle, or a wall group's connection.
 */
export function AnswerJudging({
  verdicts,
  answering = 'question',
  teamId,
  can,
  take,
  outcome,
}: HostControls & {
  verdicts: Verdict[];
  answering?: 'question' | 'puzzle' | 'connection';
  teamId: string;
  /** The state an action would lead to, or null if it can't be taken now */
  outcome: (action: StateAction) => SessionState | null;
}) {
  const verdict = verdicts.find((v) => v.teamId === teamId);
  const judge = (correct: boolean): StateAction => ({
    type: 'JUDGE_ANSWER',
    teamId,
    correct,
  });
  // What the engine would score each, so the rules live in one place
  const pointsFor = (correct: boolean) =>
    outcome(judge(correct))?.decisions.at(-1)?.points;
  const right = pointsFor(true);
  const wrong = pointsFor(false);

  return (
    <>
      <p className="min-h-5 w-full text-neutral-600">
        {verdict &&
          (verdict.correct
            ? `Right this ${answering}, ${signed(verdict.points)}`
            : `Wrong this ${answering}${
                verdict.points ? `, ${signed(verdict.points)}` : ''
              }`)}
      </p>
      <button
        type="button"
        onClick={() => void take(judge(true))}
        disabled={!can(judge(true))}
        className="rounded-md bg-green-700 px-3 py-1.5 text-white hover:bg-green-800 disabled:opacity-40 disabled:hover:bg-green-700"
      >
        Right{right !== undefined && ` ${signed(right)}`}
      </button>
      <button
        type="button"
        onClick={() => void take(judge(false))}
        disabled={!can(judge(false))}
        className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800 disabled:opacity-40 disabled:hover:bg-red-700"
      >
        Wrong{wrong ? ` ${signed(wrong)}` : ''}
      </button>
    </>
  );
}

/** Points with their sign, a true minus for those taken away. */
function signed(points: number) {
  return points < 0 ? `−${-points}` : `+${points}`;
}
