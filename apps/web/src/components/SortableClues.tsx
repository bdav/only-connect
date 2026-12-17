import { useState, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

type TextClue = { kind: 'text'; text: string };

let nextKey = 0;
/** Ids for the clues, which travel with them as they move. Never saved. */
const freshKeys = (count: number) =>
  Array.from({ length: count }, () => `clue-key-${nextKey++}`);

/**
 * A question's clues in the order they're revealed, as a row of tiles, 4
 * across, or 2 by 2 where 4 can't fit, each dragged to a new place by its
 * grip, or moved from the keyboard with Space and the arrows. A tile's
 * label, Clue 1 onwards, is its place, so it changes as it's dropped.
 * `after` is a tile that stays last and never moves, such as a Sequence's
 * 4th item.
 */
export function SortableClues({
  clues,
  onChange,
  after,
}: {
  clues: TextClue[];
  onChange: (clues: TextClue[]) => void;
  after?: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  // A clue must keep its id as it moves, or on dropping dnd-kit animates
  // whichever clue now holds the dragged one's old id, and the list jumps
  const [keys, setKeys] = useState(() => freshKeys(clues.length));
  if (keys.length !== clues.length) setKeys(freshKeys(clues.length));

  const positionOf = (key: UniqueIdentifier) => keys.indexOf(String(key));

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const [from, to] = [positionOf(active.id), positionOf(over.id)];
    setKeys(arrayMove(keys, from, to));
    onChange(arrayMove(clues, from, to));
  }

  const named = (key: UniqueIdentifier) => {
    const text = clues[positionOf(key)]?.text.trim();
    return `Clue ${positionOf(key) + 1}${text ? `, ${text},` : ''}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${named(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${named(active.id)} is now in position ${positionOf(over.id) + 1} of ${clues.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${named(active.id)} dropped in position ${positionOf(over.id) + 1} of ${clues.length}.`
        : `${named(active.id)} put back.`,
    onDragCancel: ({ active }) => `${named(active.id)} put back.`,
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To move a clue, press Space or Enter, then the arrow keys. Press Space or Enter again to drop it, or Escape to put it back.',
        },
      }}
    >
      <SortableContext items={keys} strategy={rectSortingStrategy}>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {clues.map((clue, index) => (
            <SortableClue
              key={keys[index]}
              sortableId={keys[index]!}
              index={index}
              clue={clue}
              onChange={(text) =>
                onChange(
                  clues.map((other, at) =>
                    at === index ? { ...other, text } : other,
                  ),
                )
              }
            />
          ))}
          {after && <li className="min-w-0">{after}</li>}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableClue({
  sortableId,
  index,
  clue,
  onChange,
}: {
  sortableId: string;
  index: number;
  clue: TextClue;
  onChange: (text: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sortableId });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`min-w-0 rounded-md bg-white ${isDragging ? 'relative z-10 shadow-md' : ''}`}
    >
      <label
        htmlFor={`clue-${index}`}
        className="block text-sm text-neutral-600"
      >
        Clue {index + 1}
      </label>
      <div className="mt-1 flex h-10 items-center rounded-md border border-neutral-300 bg-white focus-within:ring-2 focus-within:ring-neutral-400">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Move clue ${index + 1}`}
          className="flex h-full w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <input
          id={`clue-${index}`}
          value={clue.text}
          onChange={(e) => onChange(e.target.value)}
          maxLength={500}
          className="h-full min-w-0 flex-1 rounded-r-md pr-3 pl-1 outline-none"
        />
      </div>
    </li>
  );
}
