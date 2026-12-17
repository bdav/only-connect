import { type PausedBy } from '@/hooks/useHostedSession';
import { useReload } from '@/hooks/useReload';

const WHY: Record<PausedBy, string> = {
  RECONNECTING: 'Reconnecting, controls paused',
  OUTDATED: 'This page has been updated, controls paused.',
  REFUSED: 'This page has stopped following the session, controls paused.',
};

/**
 * Says why the host's controls are paused, and offers a reload when that's
 * what brings them back. It opens covered again, as any presenter does.
 */
export function PausedNotice({ paused }: { paused: PausedBy }) {
  const { mayReload, reload } = useReload();
  // Only an updated page may need more than one
  const wait = paused === 'OUTDATED' && !mayReload;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-md bg-amber-100 px-4 py-2 text-amber-950 shadow-md ring-1 ring-amber-300"
    >
      <span>
        {WHY[paused]}
        {wait && ' You can reload it within a minute.'}
      </span>
      {paused !== 'RECONNECTING' && (
        <button
          type="button"
          onClick={reload}
          disabled={wait}
          className="rounded-md bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-700 disabled:opacity-40 disabled:hover:bg-neutral-900"
        >
          Reload
        </button>
      )}
    </div>
  );
}
