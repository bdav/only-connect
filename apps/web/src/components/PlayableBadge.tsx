/** Whether a question or game is playable, shown as Ready, or still a Draft. */
export function PlayableBadge({ playable }: { playable: boolean }) {
  return playable ? (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
      Ready
    </span>
  ) : (
    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700">
      Draft
    </span>
  );
}
