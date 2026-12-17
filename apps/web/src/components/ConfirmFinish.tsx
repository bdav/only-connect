import { useState } from 'react';
import { questionStatus, type SessionState } from 'game';
import { ModalDialog } from '@/components/ModalDialog';
import { PausedNotice } from '@/components/PausedNotice';
import { type PausedBy } from '@/hooks/useHostedSession';

/** How many questions play has never been on. */
function unreachedCount(state: SessionState) {
  return state.progress.flatMap((questions, round) =>
    questions.filter(
      (_, question) =>
        questionStatus(state, { round, question }) === 'NOT_REACHED',
    ),
  ).length;
}

/**
 * Asks the host before finishing, in a dialog, as nothing can be done after
 * it. It stays until the finish is saved, when the page it's on goes, or
 * says why it couldn't be.
 */
export function ConfirmFinish({
  endsEarly,
  state,
  saving,
  paused,
  failure,
  onFinish,
  onCancel,
}: {
  endsEarly: boolean;
  state: SessionState;
  saving: boolean;
  paused: PausedBy | null;
  /** Why the host's latest action didn't happen, whichever it was */
  failure: string | null;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const unreached = unreachedCount(state);
  // Until then, the failure is an earlier action's
  const [tried, setTried] = useState(false);
  return (
    <ModalDialog
      title={endsEarly ? 'End the session early?' : 'Finish the session?'}
      onClose={onCancel}
      busy={saving}
    >
      <p className="mt-2 text-neutral-700">
        {endsEarly &&
          `${
            unreached === 1
              ? "1 question hasn't"
              : `${unreached} questions haven't`
          } been reached. `}
        The audience will see the final scores, and nothing can be changed or
        undone afterwards.
      </p>
      {tried && failure && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {failure}
        </p>
      )}
      {paused && (
        <div className="mt-4">
          <PausedNotice paused={paused} />
        </div>
      )}
      {/* Cancel first, so the dialog opens with the focus on it */}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-md px-4 py-2 text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            setTried(true);
            onFinish();
          }}
          disabled={saving || paused !== null}
          className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
        >
          {endsEarly ? 'End session' : 'Finish session'}
        </button>
      </div>
    </ModalDialog>
  );
}
