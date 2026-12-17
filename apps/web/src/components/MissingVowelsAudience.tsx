import { type QuestionView } from 'game';

const PLACE =
  'flex items-center justify-center rounded-lg border-2 p-4 text-center font-semibold';
const EMPTY = 'border-dashed border-neutral-300 bg-neutral-50';

/**
 * A Missing Vowels category on the audience screen, as the editor's preview
 * shows it: the category, which puzzle of how many, and the current puzzle,
 * with its phrase beneath once revealed. Never an earlier phrase, nor a
 * future puzzle, which the Public View never holds.
 */
export function MissingVowelsAudience({
  view,
}: {
  view: QuestionView<'MISSING_VOWELS'>;
}) {
  const { current } = view;
  return (
    <div className="mt-8 text-center">
      <h2 className="text-4xl font-bold">{view.category}</h2>
      <p className="mt-2 min-h-7 text-xl text-neutral-600">
        {current && `${current.number} of ${view.phraseCount}`}
      </p>
      <section
        aria-label="Puzzle"
        className={`${PLACE} mt-6 min-h-40 text-6xl tracking-wider whitespace-pre-wrap ${
          current ? 'border-neutral-900' : EMPTY
        }`}
      >
        {/* Trimmed as the editor's preview shows it */}
        {current?.puzzle.trim()}
      </section>
      <section
        aria-label="Phrase"
        className={`${PLACE} mt-6 min-h-24 text-4xl ${
          current?.phrase ? 'border-neutral-900' : EMPTY
        }`}
      >
        {current?.phrase}
      </section>
    </div>
  );
}
