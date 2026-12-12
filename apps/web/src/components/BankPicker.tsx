import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { type SupportedRoundType } from 'game';
import { MaskedTitle } from '@/components/MaskedTitle';
import { PlayableBadge } from '@/components/PlayableBadge';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { type RouterOutputs } from '@/lib/trpc';

/** A question as the bank lists it. */
export type BankQuestion = RouterOutputs['questions']['list'][number];

/** Where focus goes once an added question has left the list. */
type FocusTarget = { to: 'question'; id: string } | { to: 'close' };

/**
 * The bank's questions of a round's type that aren't in it yet, to add. A
 * panel of its own, headed and tinted, so it doesn't read as more of the
 * round. Its close button and Escape close it, through `onClose`. It stays
 * open as questions are added, as a round often takes several in a row: focus
 * moves on to the next question, and the status line says what was added.
 */
export function BankPicker({
  id,
  type,
  questions,
  inRound,
  showTitles,
  onAdd,
  onClose,
}: {
  id: string;
  type: SupportedRoundType;
  questions: Map<string, BankQuestion>;
  inRound: string[];
  showTitles: boolean;
  onAdd: (questionId: string) => void;
  onClose: () => void;
}) {
  const label = ROUND_TYPE_LABELS[type];
  const choices = [...questions.values()].filter(
    (question) => question.roundType === type && !inRound.includes(question.id),
  );
  const [added, setAdded] = useState<string | null>(null);
  // A new object each time, so focus moves even to the same target as before
  const [focusNext, setFocusNext] = useState<FocusTarget | null>(null);
  const addButtons = useRef(new Map<string, HTMLButtonElement>());
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!focusNext) return;
    const target =
      focusNext.to === 'question'
        ? addButtons.current.get(focusNext.id)
        : closeButton.current;
    target?.focus();
  }, [focusNext]);

  function add(index: number) {
    const question = choices[index];
    const next = choices[index + 1] ?? choices[index - 1];
    setAdded(question.codename);
    setFocusNext(next ? { to: 'question', id: next.id } : { to: 'close' });
    onAdd(question.id);
  }

  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className="mt-3 rounded-md border border-neutral-200 bg-neutral-100 p-3"
    >
      <div className="flex items-start gap-2">
        <h3 id={`${id}-heading`} className="flex-1 text-sm font-medium">
          From your bank: {label} questions not in this round
        </h3>
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          aria-label="Close the bank"
          className="-m-1 flex size-7 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200 hover:text-neutral-800"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <p role="status" className="text-sm text-neutral-600">
        {added && `Added ${added} to this round.`}
      </p>
      {choices.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-600">
          Every {label} question in your bank is in this round.
        </p>
      ) : (
        <ul
          aria-label="Questions in your bank"
          className="mt-2 max-h-72 divide-y divide-neutral-200 overflow-y-auto rounded-md border border-neutral-200 bg-white"
        >
          {choices.map((question, index) => (
            <li key={question.id} className="flex items-center gap-2 px-3 py-2">
              <span className="w-48 shrink-0 truncate font-medium">
                {question.codename}
              </span>
              <span className="flex min-w-0 flex-1 text-sm text-neutral-600">
                <MaskedTitle
                  title={question.title}
                  roundType={question.roundType}
                  codename={question.codename}
                  showAll={showTitles}
                />
              </span>
              <PlayableBadge playable={question.playable} />
              <button
                ref={(button) => {
                  if (button) addButtons.current.set(question.id, button);
                  else addButtons.current.delete(question.id);
                }}
                type="button"
                onClick={() => add(index)}
                aria-label={`Add ${question.codename}`}
                className="rounded-md border border-neutral-300 px-2 py-1 text-sm hover:bg-neutral-50"
              >
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
