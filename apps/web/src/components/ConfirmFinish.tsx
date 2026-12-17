import { questionStatus, type SessionState } from 'game';

/** How many questions play has never been on. */
function unreachedCount(state: SessionState) {
  return state.progress.flatMap((questions, round) =>
    questions.filter(
      (_, question) =>
        questionStatus(state, { round, question }) === 'NOT_REACHED',
    ),
  ).length;
}

/** Asks the host before finishing, as nothing can be done after it. */
export function ConfirmFinish({
  endsEarly,
  state,
  saving,
  onFinish,
  onCancel,
}: {
  endsEarly: boolean;
  state: SessionState;
  saving: boolean;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const unreached = unreachedCount(state);
  return (
    <section
      aria-labelledby="confirm-finish"
      className="mt-4 rounded-md border border-neutral-300 bg-neutral-50 p-4"
    >
      <h2 id="confirm-finish" className="text-lg font-semibold">
        {endsEarly ? 'End the session early?' : 'Finish the session?'}
      </h2>
      <p className="mt-1 text-sm text-neutral-700">
        {endsEarly &&
          `${
            unreached === 1
              ? "1 question hasn't"
              : `${unreached} questions haven't`
          } been reached. `}
        The audience will see the final scores, and nothing can be changed or
        undone afterwards.
      </p>
      <div className="mt-3 flex gap-2 text-sm">
        <button
          type="button"
          onClick={onFinish}
          disabled={saving}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-white hover:bg-neutral-700 disabled:opacity-40"
        >
          {endsEarly ? 'End session' : 'Finish session'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-neutral-700 hover:bg-neutral-100"
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
