import { useState } from 'react';
import { type SupportedRoundType } from 'game';
import { ModalDialog } from '@/components/ModalDialog';
import { QUESTION_OF_TYPE, ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { trpc } from '@/lib/trpc';

/** What converting does to the question's parts, by what it becomes. */
const WHAT_MOVES: Partial<Record<SupportedRoundType, string>> = {
  SEQUENCES:
    'Its clues stay in their places: the 4th clue becomes the 4th item, and the connection the rule.',
  CONNECTIONS:
    'Its clues stay in their places: the 4th item becomes the 4th clue, and the rule the connection.',
};

const listOf = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/**
 * Asks before converting a question to another round type, in a dialog,
 * naming the games holding it, which won't be Ready until it's moved. It
 * stays until the conversion is done, when the editor shows the question
 * as it is now, or says why it couldn't be.
 */
export function ConfirmConvert({
  id,
  to,
  onConvert,
  onCancel,
}: {
  id: string;
  to: SupportedRoundType;
  onConvert: () => Promise<void>;
  onCancel: () => void;
}) {
  const holding = trpc.questions.gamesHolding.useQuery({ id });
  const [converting, setConverting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function convert() {
    setFailed(false);
    setConverting(true);
    try {
      await onConvert();
    } catch {
      setFailed(true);
      setConverting(false);
    }
  }

  return (
    <ModalDialog
      title={`Change to ${QUESTION_OF_TYPE[to]}?`}
      onClose={onCancel}
      busy={converting}
    >
      <p className="mt-2 text-neutral-700">{WHAT_MOVES[to]}</p>
      <p className="mt-2 text-neutral-700">
        {holding.isPending
          ? "Checking which games it's in…"
          : !holding.data
            ? "Couldn't check which games it's in, so it can't be changed yet. Cancel, then try again."
            : holding.data.length === 0
              ? "It isn't in any game."
              : `It's in ${listOf.format(
                  holding.data.map(
                    (game) => game.name.trim() || 'Untitled game',
                  ),
                )}, which won't be Ready until it's moved to a ${ROUND_TYPE_LABELS[to]} round.`}{' '}
        Sessions already played keep their own copy.
      </p>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          Couldn&apos;t change it. Try again.
        </p>
      )}
      {/* Cancel first, so the dialog opens with the focus on it */}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={converting}
          className="rounded-md px-4 py-2 text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void convert()}
          // Only once the games it's in have been named
          disabled={converting || !holding.data}
          className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
        >
          {converting ? 'Changing…' : 'Change'}
        </button>
      </div>
    </ModalDialog>
  );
}
