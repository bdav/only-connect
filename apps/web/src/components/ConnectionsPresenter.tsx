import {
  type HostAction,
  type PlayAction,
  type PlayState,
  type QuestionInPlay,
} from 'game';
import { CluesToReveal, HostExplanation } from '@/components/HostQuestion';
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

  const connectionToggle: HostAction = connectionRevealed
    ? { type: 'HIDE_CONNECTION' }
    : { type: 'REVEAL_CONNECTION' };

  return (
    <>
      <CluesToReveal
        clues={clues}
        cluesRevealed={cluesRevealed}
        can={can}
        take={take}
        className="mt-6 grid gap-3 sm:grid-cols-4"
      />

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

      <HostExplanation explanation={explanation} />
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
