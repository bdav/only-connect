import { type AutosaveStatus } from '@/hooks/useAutosave';

/** Quiet while things are fine; plain to see when saving has failed. */
export function SaveIndicator({
  status,
  refusal,
}: {
  status: AutosaveStatus;
  refusal: string | null;
}) {
  if (status === 'saving') {
    return <span className="text-sm text-neutral-500">Saving…</span>;
  }
  if (status === 'saved') {
    return <span className="text-sm text-neutral-500">Saved</span>;
  }
  if (status === 'failed' || status === 'refused') {
    return (
      <span
        role="alert"
        className="rounded-md bg-red-100 px-2 py-0.5 text-sm font-medium text-red-800"
      >
        {status === 'failed' ? 'Not saved: retrying…' : `Not saved. ${refusal}`}
      </span>
    );
  }
  return null;
}
