import { type SequencesContent } from 'game';
import { SortableClues } from '@/components/SortableClues';

/**
 * A Sequence's clues and 4th item, as a row of tiles, with its rule beneath.
 * The clues move; the 4th item stays last, as it's what the teams name.
 */
export function SequencesFields({
  content,
  onChange,
}: {
  content: SequencesContent;
  onChange: (change: Partial<SequencesContent>) => void;
}) {
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="font-medium">
          Clues, in the order they&apos;re revealed, then the 4th item the teams
          name
        </legend>
        <SortableClues
          clues={content.clues}
          onChange={(clues) => onChange({ clues })}
          after={
            <>
              <label
                htmlFor="fourth-item"
                className="block text-sm text-neutral-600"
              >
                4th item
              </label>
              <input
                id="fourth-item"
                value={content.fourthItem.text}
                onChange={(e) =>
                  onChange({
                    fourthItem: { ...content.fourthItem, text: e.target.value },
                  })
                }
                maxLength={500}
                className="mt-1 h-10 w-full rounded-md border border-dashed border-neutral-400 px-3"
              />
            </>
          }
        />
      </fieldset>

      <div>
        <label htmlFor="rule" className="block font-medium">
          Rule
        </label>
        <p id="rule-hint" className="text-sm text-neutral-600">
          What orders them, such as &ldquo;Planets in order from the Sun&rdquo;.
          The audience sees it once you reveal the answer.
        </p>
        <input
          id="rule"
          aria-describedby="rule-hint"
          value={content.rule}
          onChange={(e) => onChange({ rule: e.target.value })}
          maxLength={500}
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
        />
      </div>
    </>
  );
}
