import { Link } from 'react-router-dom';
import { SESSION_STATUS_LABELS } from '@/lib/sessionLabels';
import { type RouterOutputs } from '@/lib/trpc';

/**
 * Every session started from a game, newest first: an unfinished one to
 * resume, or a finished one's final scores to open.
 */
export function GameSessions({
  sessions,
}: {
  sessions: RouterOutputs['sessions']['list'];
}) {
  return (
    <section aria-labelledby="sessions" className="mt-10">
      <h2 id="sessions" className="font-semibold">
        Sessions
      </h2>
      <ul className="mt-2 divide-y divide-neutral-200 rounded-lg border border-neutral-200">
        {sessions.map(({ id, status, startedAt, teams }) => {
          const started = new Date(startedAt);
          const date = started.toLocaleDateString(undefined, {
            dateStyle: 'medium',
          });
          const time = started.toLocaleTimeString(undefined, {
            timeStyle: 'short',
          });
          const unfinished = status === 'UNFINISHED';
          return (
            <li
              key={id}
              className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm"
            >
              <span>
                {date}, {time}
              </span>{' '}
              <span className={unfinished ? 'font-medium' : 'text-neutral-600'}>
                {SESSION_STATUS_LABELS[status]}
              </span>{' '}
              <span className="min-w-0 break-words text-neutral-600">
                {teams.map(({ name, score }) => `${name} ${score}`).join(' · ')}
              </span>
              <Link
                to={`/sessions/${id}`}
                className="ml-auto font-medium underline hover:text-neutral-700"
              >
                {unfinished ? 'Resume' : 'Final scores'}
                <span className="sr-only">
                  , session started {date}, {time}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
