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
 * A Sequence for the host: its 3 clues, then its answer, the 4th item and
 * rule together, which pressing shows to the room or hides again, and the
 * explanation, which only the host ever sees.
 */
export function SequencesToReveal({
  question,
  can,
  take,
}: HostControls & {
  question: QuestionInPlay<'SEQUENCES'>;
}) {
  const { clues, fourthItem, rule, explanation } = question.content;
  const { cluesRevealed, answerRevealed } = question.play;

  const answerToggle: HostAction = answerRevealed
    ? { type: 'HIDE_ANSWER' }
    : { type: 'REVEAL_ANSWER' };

  return (
    <>
      {/* The answer takes the 4th place, after the clues */}
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <CluesToReveal
          clues={clues}
          cluesRevealed={cluesRevealed}
          can={can}
          take={take}
          className="grid gap-3 sm:col-span-3 sm:grid-cols-3"
        />

        <section aria-labelledby="answer">
          <Revealable
            revealed={answerRevealed}
            label={`Answer: ${fourthItem.text}, ${rule}`}
            onToggle={can(answerToggle) ? () => take(answerToggle) : undefined}
          >
            <h2 id="answer" className="sr-only">
              Answer
            </h2>
            <span className="text-xs text-neutral-500">4th item</span>
            <span className="text-lg font-semibold">{fourthItem.text}</span>
            <span className="mt-1 text-xs text-neutral-500">Rule</span>
            <span className="font-medium">{rule}</span>
          </Revealable>
        </section>
      </div>

      <HostExplanation explanation={explanation} />
    </>
  );
}

/** The main button's label for a step of a Sequence. */
export function SequencesStepLabel({
  step,
  play,
}: {
  step: PlayAction;
  play: PlayState<'SEQUENCES'>;
}) {
  switch (step.type) {
    case 'REVEAL_CLUE':
      return `Reveal clue ${play.cluesRevealed + 1}`;
    case 'REVEAL_ANSWER':
      return 'Reveal answer';
    // No other is one of its steps
    default:
      return null;
  }
}
