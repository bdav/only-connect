import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { type SequencesContent } from 'game';
import { SortableClues, type CluePlace } from '@/components/SortableClues';

type Item = SequencesContent['fourthItem'];

/**
 * A Sequence's clues and 4th item as one row, with its rule beneath. Any
 * item moves to any place, and whichever is in the last place is the 4th
 * item, so a sequence written backwards can be put right by reversing it.
 */
export function SequencesFields({
  content,
  onChange,
}: {
  content: SequencesContent;
  onChange: (change: Partial<SequencesContent>) => void;
}) {
  // Said aloud as a reversal happens, as dnd-kit says a move
  const [reversed, setReversed] = useState('');
  const items = [...content.clues, content.fourthItem];
  const places: CluePlace[] = [
    ...content.clues.map((_, index) => ({ label: `Clue ${index + 1}` })),
    { label: '4th item', dashed: true },
  ];

  /** The row's order saved as the content's: the last is the 4th item. */
  function changeItems(changed: Item[]) {
    onChange({
      clues: changed.slice(0, -1),
      fourthItem: changed.at(-1)!,
    });
  }

  function reverse() {
    const changed = items.toReversed();
    changeItems(changed);
    const named = changed.map(({ text }) => text.trim() || 'an empty clue');
    setReversed(
      `Reversed: ${named.slice(0, -1).join(', ')}, then ${named.at(-1)}.`,
    );
  }

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="font-medium">
          Clues, in the order they&apos;re revealed, then the 4th item the teams
          name
        </legend>
        <SortableClues
          clues={items}
          places={places}
          onChange={(changed) => {
            // Emptied, so the next reversal is heard even if it reads the same
            setReversed('');
            changeItems(changed);
          }}
        />
        <button
          type="button"
          onClick={reverse}
          className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2 py-1 text-sm hover:bg-neutral-100"
        >
          <ArrowLeftRight className="size-4" aria-hidden />
          Reverse
        </button>
        <p aria-live="polite" className="sr-only">
          {reversed}
        </p>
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
