import { type ConnectionsContent } from 'game';
import { SortableClues } from '@/components/SortableClues';

/** A Connections question's clues and connection, as its editor shows them. */
export function ConnectionsFields({
  content,
  onChange,
}: {
  content: ConnectionsContent;
  onChange: (change: Partial<ConnectionsContent>) => void;
}) {
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="font-medium">
          Clues, in the order they&apos;re revealed
        </legend>
        <SortableClues
          clues={content.clues}
          places={content.clues.map((_, index) => ({
            label: `Clue ${index + 1}`,
          }))}
          onChange={(clues) => onChange({ clues })}
        />
      </fieldset>

      <div>
        <label htmlFor="connection" className="block font-medium">
          Connection
        </label>
        <input
          id="connection"
          value={content.connection}
          onChange={(e) => onChange({ connection: e.target.value })}
          maxLength={500}
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
        />
      </div>
    </>
  );
}
