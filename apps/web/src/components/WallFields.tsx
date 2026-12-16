import { useId } from 'react';
import {
  isPlayable,
  matchingClue,
  type WallContent,
  type WallTile,
} from 'game';
import { WallPreview } from '@/components/WallPreview';

type Group = WallContent['groups'][number];
type Update = (content: WallContent) => WallContent;

const withGroup =
  (index: number, change: (group: Group) => Group): Update =>
  (content) => ({
    ...content,
    groups: content.groups.map((group, at) =>
      at === index ? change(group) : group,
    ),
  });

/**
 * A Connecting Wall's groups, as its editor shows them: each one's 4 clues,
 * connection and optional explanation. A clue the same as another is told
 * so, as the wall can't be Ready with both. Once it's Ready, the author can
 * play it.
 */
export function WallFields({
  content,
  onChange,
}: {
  content: WallContent;
  onChange: (update: Update) => void;
}) {
  const id = useId();

  return (
    <>
      <div className="text-sm text-neutral-600">
        <p>
          The clues are shuffled together on the wall, so a clue that seems to
          fit another group makes a good red herring. Check there&apos;s only
          one way to solve it.
        </p>
        <p id={`${id}-explanation-hint`} className="mt-2">
          A group&apos;s explanation is a note for you as quizmaster, such as
          why the answer is right. You&apos;ll see it in the Quizmaster view;
          the audience never will.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {content.groups.map((group, index) => (
          <fieldset
            key={index}
            className="min-w-0 space-y-2 rounded-md border border-neutral-200 p-3"
          >
            <legend className="px-1 font-medium">Group {index + 1}</legend>
            <ol className="space-y-2">
              {group.clues.map((clue, clueIndex) => (
                <ClueField
                  key={clueIndex}
                  id={`${id}-${index}-clue-${clueIndex}`}
                  number={clueIndex + 1}
                  text={clue.text}
                  same={matchingClue(content, {
                    group: index,
                    clue: clueIndex,
                  })}
                  onChange={(text) =>
                    onChange(
                      withGroup(index, (current) => ({
                        ...current,
                        clues: current.clues.map((other, at) =>
                          at === clueIndex ? { ...other, text } : other,
                        ),
                      })),
                    )
                  }
                />
              ))}
            </ol>
            <div>
              <label
                htmlFor={`${id}-${index}-connection`}
                className="block text-sm font-medium"
              >
                Connection
              </label>
              <input
                id={`${id}-${index}-connection`}
                value={group.connection}
                onChange={(e) => {
                  const connection = e.target.value;
                  onChange(
                    withGroup(index, (current) => ({ ...current, connection })),
                  );
                }}
                maxLength={500}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
              />
            </div>
            <div>
              <label
                htmlFor={`${id}-${index}-explanation`}
                className="block text-sm font-medium"
              >
                Explanation{' '}
                <span className="font-normal text-neutral-600">(optional)</span>
              </label>
              <textarea
                id={`${id}-${index}-explanation`}
                aria-describedby={`${id}-explanation-hint`}
                value={group.explanation}
                onChange={(e) => {
                  const explanation = e.target.value;
                  onChange(
                    withGroup(index, (current) => ({
                      ...current,
                      explanation,
                    })),
                  );
                }}
                maxLength={2000}
                rows={2}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
              />
            </div>
          </fieldset>
        ))}
      </div>

      <section
        aria-labelledby={`${id}-preview`}
        className="rounded-md border border-neutral-200 bg-neutral-100 p-3"
      >
        <h2 id={`${id}-preview`} className="text-sm font-medium">
          Play the wall
        </h2>
        {isPlayable({ roundType: 'WALL', content }) ? (
          <WallPreview content={content} />
        ) : (
          <p className="mt-1 text-sm text-neutral-600">
            Once the wall is Ready, you can play it here to try it out.
          </p>
        )}
      </section>
    </>
  );
}

function ClueField({
  id,
  number,
  text,
  same,
  onChange,
}: {
  id: string;
  number: number;
  text: string;
  same: WallTile | null;
  onChange: (text: string) => void;
}) {
  return (
    <li>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="w-12 shrink-0 text-sm text-neutral-600">
          Clue {number}
        </label>
        <input
          id={id}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={same ? true : undefined}
          aria-describedby={same ? `${id}-same` : undefined}
          maxLength={500}
          className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2 aria-invalid:border-red-600"
        />
      </div>
      {same && (
        <p id={`${id}-same`} className="mt-1 text-sm text-red-700">
          It&apos;s the same as clue {same.clue + 1} in group {same.group + 1},
          so nobody could tell them apart. Change one of them.
        </p>
      )}
    </li>
  );
}
