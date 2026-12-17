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

/**
 * A place in the row, which keeps its label and look whichever clue is in
 * it, such as a Sequence's 4th item, dashed.
 */
export type CluePlace = { label: string; dashed?: boolean };

let nextKey = 0;
/** Ids for the clues, which travel with them as they move. Never saved. */
const freshKeys = (count: number) =>
  Array.from({ length: count }, () => `clue-key-${nextKey++}`);

const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A question's clues in the order they're revealed, side by side, 4 across,
 * or 2 by 2 where 4 can't fit. Each place keeps its label; only a clue's
 * field moves, dragged to another place by its grip, or moved from the
 * keyboard with Space and the arrows. While one is moved, it lifts, and the
 * place it would drop into is outlined.
 */
export function SortableClues({
  clues,
  places,
  onChange,
}: {
  clues: TextClue[];
  /** One for each clue, in order */
  places: CluePlace[];
  onChange: (clues: TextClue[]) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  // A clue must keep its id as it moves, or on dropping dnd-kit animates
  // whichever clue now holds the dragged one's old id, and the row jumps
  const [keys, setKeys] = useState(() => freshKeys(clues.length));
  if (keys.length !== clues.length) setKeys(freshKeys(clues.length));
  // The place of the clue being moved, and the place it would drop into
  const [moving, setMoving] = useState<{ from: number; to: number } | null>(
    null,
  );
  // Where each clue is shown meanwhile, so it takes that place's look
  const shownAt = (index: number) =>
    moving
      ? arrayMove(
          clues.map((_, at) => at),
          moving.from,
          moving.to,
        ).indexOf(index)
      : index;

  const positionOf = (key: UniqueIdentifier) => keys.indexOf(String(key));
  const placeOf = (key: UniqueIdentifier) =>
    places[positionOf(key)]?.label ?? '';

  function handleDragEnd({ active, over }: DragEndEvent) {
    setMoving(null);
    if (!over || active.id === over.id) return;
    const [from, to] = [positionOf(active.id), positionOf(over.id)];
    setKeys(arrayMove(keys, from, to));
    onChange(arrayMove(clues, from, to));
  }

  const named = (key: UniqueIdentifier) =>
    clues[positionOf(key)]?.text.trim() || 'An empty clue';
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${named(active.id)} from ${placeOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${named(active.id)} is over ${placeOf(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${named(active.id)} dropped into ${placeOf(over.id)}.`
        : `${named(active.id)} put back into ${placeOf(active.id)}.`,
    onDragCancel: ({ active }) =>
      `${named(active.id)} put back into ${placeOf(active.id)}.`,
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => {
        const from = positionOf(active.id);
        setMoving({ from, to: from });
      }}
      onDragOver={({ over }) =>
        setMoving(
          (current) =>
            current && {
              ...current,
              // Off the row, it would be put back
              to: over ? positionOf(over.id) : current.from,
            },
        )
      }
      onDragEnd={handleDragEnd}
      onDragCancel={() => setMoving(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To move a clue to another place, press Space or Enter, then the arrow keys. Press Space or Enter again to drop it, or Escape to put it back.',
        },
      }}
    >
      <SortableContext items={keys} strategy={rectSortingStrategy}>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {places.map((place, index) => (
            <li key={index} data-place={index} className="min-w-0">
              <label
                htmlFor={`clue-${index}`}
                className="block text-sm text-neutral-600"
              >
                {place.label}
              </label>
              {/* The place itself, outlined while a clue would drop here */}
              <div
                className={`mt-1 h-10 rounded-md ${
                  moving?.to === index
                    ? 'outline-2 outline-offset-2 outline-neutral-900'
                    : ''
                }`}
              >
                {clues[index] && (
                  <SortableClue
                    key={keys[index]}
                    sortableId={keys[index]!}
                    index={index}
                    place={place}
                    shownIn={places[shownAt(index)] ?? place}
                    clue={clues[index]}
                    onChange={(text) =>
                      onChange(
                        clues.map((other, at) =>
                          at === index ? { ...other, text } : other,
                        ),
                      )
                    }
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableClue({
  sortableId,
  index,
  place,
  shownIn,
  clue,
  onChange,
}: {
  sortableId: string;
  index: number;
  place: CluePlace;
  /** The place it's shown in while a clue is moved, whose look it takes */
  shownIn: CluePlace;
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
  } = useSortable({
    id: sortableId,
    // With reduced motion the others move at once to make room
    transition: reducedMotion() ? null : undefined,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex h-full items-center rounded-md border bg-white focus-within:ring-2 focus-within:ring-neutral-400 ${
        shownIn.dashed
          ? 'border-dashed border-neutral-500'
          : 'border-neutral-300'
      } ${isDragging ? 'relative z-10 shadow-lg' : ''}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move ${place.label.toLowerCase()}`}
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
  );
}
