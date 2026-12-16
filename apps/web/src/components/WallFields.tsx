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
 * A Connecting Wall's groups, as its editor shows them: each one's 4 clues
 * in a row, as they'd sit on the wall, with its connection and optional
 * explanation beneath. A clue the same as another is told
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

      <div className="space-y-4">
        {content.groups.map((group, index) => (
          <fieldset
            key={index}
            className="min-w-0 space-y-2 rounded-md border border-neutral-200 p-3"
          >
            <legend className="px-1 font-medium">Group {index + 1}</legend>
            {/* Side by side, or 2 by 2 where 4 can't fit across */}
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {group.clues.map((clue, clueIndex) => (
                <ClueField
                  key={clueIndex}
                  id={`${id}-${index}-clue-${clueIndex}`}
                  name={`Group ${index + 1}, clue ${clueIndex + 1}`}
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
  name,
  text,
  same,
  onChange,
}: {
  id: string;
  name: string;
  text: string;
  same: WallTile | null;
  onChange: (text: string) => void;
}) {
  return (
    <li className="min-w-0">
      <input
        aria-label={name}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={same ? true : undefined}
        aria-describedby={same ? `${id}-same` : undefined}
        maxLength={500}
        className="w-full rounded-md border border-neutral-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {same && (
        <p id={`${id}-same`} className="mt-1 text-sm text-red-700">
          Reads the same as group {same.group + 1}, clue {same.clue + 1}. Change
          one of them.
        </p>
      )}
    </li>
  );
}
