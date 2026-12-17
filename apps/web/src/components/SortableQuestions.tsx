import { GripVertical, X } from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { fitsRound, type RoundType } from 'game';
import { MaskedTitle } from '@/components/MaskedTitle';
import { PlayableBadge } from '@/components/PlayableBadge';
import { type BackTo } from '@/lib/backTo';
import { QUESTION_OF_TYPE } from '@/lib/questionLabels';

/** What a round shows of each of its questions. */
export type QuestionSummary = {
  id: string;
  codename: string;
  title: string | null;
  roundType: RoundType;
  playable: boolean;
};

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

/**
 * A round's questions in the order they're played, each dragged to a new
 * place by its handle, or moved from the keyboard with Space and the arrows,
 * as clues are (`SortableClues`). A question is in a round at most once, so
 * its id is its sortable id. Each links to its editor, which leads back here.
 * One of another type than the round's, as one converted since it was added
 * is, is marked out of place instead of Ready or Draft.
 */
export function SortableQuestions({
  roundType,
  questions,
  showTitles,
  backTo,
  onReorder,
  onRemove,
}: {
  roundType: RoundType;
  questions: QuestionSummary[];
  showTitles: boolean;
  backTo: BackTo;
  onReorder: (questionIds: string[]) => void;
  onRemove: (questionId: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = questions.map((question) => question.id);
  const positionOf = (id: UniqueIdentifier) => ids.indexOf(String(id));

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, positionOf(active.id), positionOf(over.id)));
  }

  const named = (id: UniqueIdentifier) =>
    questions[positionOf(id)]?.codename ?? 'Question';
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${named(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${named(active.id)} is now in position ${positionOf(over.id) + 1} of ${ids.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${named(active.id)} dropped in position ${positionOf(over.id) + 1} of ${ids.length}.`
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
            'To move a question, press Space or Enter, then the up and down arrows. Press Space or Enter again to drop it, or Escape to put it back.',
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-1">
          {questions.map((question, index) => (
            <SortableQuestion
              key={question.id}
              index={index}
              question={question}
              outOfPlace={!fitsRound({ type: roundType }, question)}
              showTitles={showTitles}
              backTo={backTo}
              onRemove={() => onRemove(question.id)}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableQuestion({
  index,
  question,
  outOfPlace,
  showTitles,
  backTo,
  onRemove,
}: {
  index: number;
  question: QuestionSummary;
  outOfPlace: boolean;
  showTitles: boolean;
  backTo: BackTo;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: question.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex h-10 items-center gap-2 rounded-md bg-white ${isDragging ? 'relative z-10 shadow-md' : ''}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move ${question.codename}`}
        className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <span className="w-5 text-right text-sm text-neutral-500">
        {index + 1}
      </span>
      {/* A fixed width, so the titles beside them line up */}
      <span className="w-48 shrink-0 truncate">
        <Link
          to={`/questions/${question.id}`}
          state={{ backTo }}
          className="font-medium hover:underline"
        >
          {question.codename}
        </Link>
      </span>
      <span className="flex min-w-0 flex-1 text-sm text-neutral-600">
        <MaskedTitle
          title={question.title}
          roundType={question.roundType}
          codename={question.codename}
          showAll={showTitles}
        />
      </span>
      {outOfPlace ? (
        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          Now {QUESTION_OF_TYPE[question.roundType]}
        </span>
      ) : (
        <PlayableBadge playable={question.playable} />
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${question.codename} from this round`}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}
