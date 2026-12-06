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

// A clue is known by its place in the list, as clues have no ids of their own
const idOf = (index: number) => `clue-${index}`;
const indexOf = (id: UniqueIdentifier) => Number(String(id).slice(5));

/**
 * A question's clues in the order they're revealed, each dragged to a new
 * place by its handle, or moved from the keyboard with Space and the arrows.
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

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onChange(arrayMove(clues, indexOf(active.id), indexOf(over.id)));
  }

  const named = (id: UniqueIdentifier) => {
    const text = clues[indexOf(id)]?.text.trim();
    return `Clue ${indexOf(id) + 1}${text ? `, ${text},` : ''}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${named(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${named(active.id)} is now in position ${indexOf(over.id) + 1} of ${clues.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${named(active.id)} dropped in position ${indexOf(over.id) + 1} of ${clues.length}.`
        : `${named(active.id)} put back.`,
    onDragCancel: ({ active }) => `${named(active.id)} put back.`,
  };

  return (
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
      <SortableContext
        items={clues.map((_, index) => idOf(index))}
        strategy={verticalListSortingStrategy}
      >
        <ol className="space-y-2">
          {clues.map((clue, index) => (
            // The label stays with its place; only the clue moves
            <li key={idOf(index)} className="flex items-center gap-2">
              <label
                htmlFor={`clue-${index}`}
                className="w-14 shrink-0 text-sm text-neutral-600"
              >
                Clue {index + 1}
              </label>
              <SortableClue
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
            </li>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableClue({
  index,
  clue,
  onChange,
}: {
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
  } = useSortable({ id: idOf(index) });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex min-w-0 flex-1 items-center gap-2 rounded-md bg-white ${isDragging ? 'relative z-10 shadow-md' : ''}`}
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
        className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2"
      />
    </div>
  );
}
