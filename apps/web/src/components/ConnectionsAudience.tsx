import { type QuestionView } from 'game';

/**
 * A Connections question on the audience screen: a place for each clue and
 * for the connection, filled in as they're revealed.
 */
export function ConnectionsAudience({
  view,
}: {
  view: QuestionView<'CONNECTIONS'>;
}) {
  return (
    <>
      <ol
        aria-label="Clues"
        className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Array.from({ length: view.clueCount }, (_, index) => {
          const clue = view.clues[index];
          return (
            <li
              key={index}
              className={`flex min-h-32 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-semibold ${
                clue
                  ? 'border-neutral-900'
                  : 'border-dashed border-neutral-300 bg-neutral-50'
              }`}
            >
              {clue?.text}
            </li>
          );
        })}
      </ol>
      <section
        aria-label="Connection"
        className={`mt-6 flex min-h-24 items-center justify-center rounded-lg border-2 p-4 text-center text-3xl font-bold ${
          view.connection
            ? 'border-neutral-900'
            : 'border-dashed border-neutral-300 bg-neutral-50'
        }`}
      >
        {view.connection}
      </section>
    </>
  );
}
