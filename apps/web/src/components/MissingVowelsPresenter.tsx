import {
  type HostAction,
  type PlayAction,
  type PlayState,
  type QuestionInPlay,
} from 'game';
import { HostExplanation } from '@/components/HostQuestion';
import { Revealable } from '@/components/Revealable';
import { type HostControls } from '@/lib/hostControls';

const CARD = 'flex h-full w-full flex-col gap-1 rounded-md border p-3';

/**
 * A Missing Vowels category for the host: its category, then every puzzle
 * with its phrase, those played and those to come, and the current one's
 * phrase, which pressing shows to the room or hides again. The explanation
 * only the host ever sees.
 */
export function MissingVowelsToReveal({
  question,
  can,
  take,
}: HostControls & {
  question: QuestionInPlay<'MISSING_VOWELS'>;
}) {
  const { category, phrases, explanation } = question.content;
  const { puzzlesShown, phraseRevealed } = question.play;

  const phraseToggle: HostAction = phraseRevealed
    ? { type: 'HIDE_PHRASE' }
    : { type: 'REVEAL_PHRASE' };

  return (
    <>
      <section aria-labelledby="category" className="mt-6">
        <p className="text-xs text-neutral-500">Category</p>
        <h2 id="category" className="text-2xl font-semibold">
          {category}
        </h2>
        <p className="text-sm text-neutral-600">
          {puzzlesShown === 0
            ? 'No puzzle out yet'
            : `Puzzle ${puzzlesShown} of ${phrases.length}`}
        </p>
      </section>

      <ol aria-label="Phrases" className="mt-3 grid gap-3 sm:grid-cols-4">
        {phrases.map((phrase, index) => {
          const number = index + 1;
          const content = (
            <>
              <span className="text-xs text-neutral-500">Puzzle {number}</span>
              <span className="text-lg font-medium tracking-wider whitespace-pre-wrap">
                {phrase.puzzle}
              </span>
              <span className="text-sm">{phrase.text}</span>
            </>
          );
          return (
            <li key={index}>
              {number === puzzlesShown ? (
                <Revealable
                  revealed={phraseRevealed}
                  label={`Phrase ${number}: ${phrase.text}`}
                  onToggle={
                    can(phraseToggle) ? () => take(phraseToggle) : undefined
                  }
                >
                  {content}
                </Revealable>
              ) : (
                <div
                  className={`${CARD} ${
                    number < puzzlesShown
                      ? 'border-neutral-200 text-neutral-500'
                      : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-500'
                  }`}
                >
                  {content}
                  <span className="mt-auto pt-1 text-xs">
                    {number < puzzlesShown ? 'Played' : 'To come'}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <HostExplanation explanation={explanation} />
    </>
  );
}

/** The main button's label for a step of a Missing Vowels category. */
export function MissingVowelsStepLabel({
  step,
  play,
}: {
  step: PlayAction;
  play: PlayState<'MISSING_VOWELS'>;
}) {
  switch (step.type) {
    case 'NEXT_PHRASE':
      return play.puzzlesShown === 0 ? 'Show puzzle 1' : 'Next puzzle';
    case 'REVEAL_PHRASE':
      return 'Reveal phrase';
    // No other is one of its steps
    default:
      return null;
  }
}
