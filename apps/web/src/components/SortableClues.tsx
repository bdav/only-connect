import { useState } from 'react';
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
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

type TextClue = { kind: 'text'; text: string };

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

// Each row is this tall, so the fixed labels line up with the clues beside them
const ROW = 'h-10';

let nextKey = 0;
/** Ids for the clues, which travel with them as they move. Never saved. */
const freshKeys = (count: number) =>
  Array.from({ length: count }, () => `clue-key-${nextKey++}`);

/**
 * A question's clues in the order they're revealed, each dragged to a new
 * place by its handle, or moved from the keyboard with Space and the arrows.
 * The labels, Clue 1 to Clue 4, stay with their places; only clues move.
 */
export function SortableClues({
  clues,
  onChange,
}: {
  clues: TextClue[];
  onChange: (clues: TextClue[]) => void;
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
    <div className="flex gap-2">
      <div className="flex flex-col gap-2">
        {clues.map((_, index) => (
          <label
            key={index}
            htmlFor={`clue-${index}`}
            className={`${ROW} flex w-14 items-center text-sm text-neutral-600`}
          >
            Clue {index + 1}
          </label>
        ))}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              'To move a clue, press Space or Enter, then the up and down arrows. Press Space or Enter again to drop it, or Escape to put it back.',
          },
        }}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ol className="flex min-w-0 flex-1 flex-col gap-2">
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
          </ol>
        </SortableContext>
      </DndContext>
    </div>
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
      className={`${ROW} flex items-center gap-2 rounded-md bg-white ${isDragging ? 'relative z-10 shadow-md' : ''}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move clue ${index + 1}`}
        className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <input
        id={`clue-${index}`}
        value={clue.text}
        onChange={(e) => onChange(e.target.value)}
        maxLength={500}
        className="h-full min-w-0 flex-1 rounded-md border border-neutral-300 px-3"
      />
    </li>
  );
}
