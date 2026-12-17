import { SEQUENCE_CLUES, type QuestionView } from 'game';

const PLACE =
  'flex min-h-32 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-semibold';
const EMPTY = 'border-dashed border-neutral-300 bg-neutral-50';

/**
 * A Sequence on the audience screen: a place for each of its clues and its
 * 4th item, a question mark until the answer is out, and its rule beneath,
 * filled in as they're revealed.
 */
export function SequencesAudience({
  view,
}: {
  view: QuestionView<'SEQUENCES'>;
}) {
  return (
    <>
      <ol
        aria-label="Sequence"
        className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Array.from({ length: SEQUENCE_CLUES }, (_, index) => {
          const clue = view.clues[index];
          return (
            <li
              key={index}
              className={`${PLACE} ${clue ? 'border-neutral-900' : EMPTY}`}
            >
              {clue?.text}
            </li>
          );
        })}
        <li
          className={`${PLACE} ${
            view.fourthItem ? 'border-neutral-900' : `${EMPTY} text-neutral-400`
          }`}
        >
          {view.fourthItem ? view.fourthItem.text : '?'}
        </li>
      </ol>
      <section
        aria-label="Rule"
        className={`mt-6 flex min-h-24 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-bold ${
          view.rule ? 'border-neutral-900' : EMPTY
        }`}
      >
        {view.rule}
      </section>
    </>
  );
}
