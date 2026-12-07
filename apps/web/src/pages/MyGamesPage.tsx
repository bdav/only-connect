import { Link, useNavigate } from 'react-router-dom';
import { PlayableBadge } from '@/components/PlayableBadge';
import { trpc } from '@/lib/trpc';

/** Home once signed in: the author's own games, last edited first. */
export default function MyGamesPage() {
  const navigate = useNavigate();
  const games = trpc.games.list.useQuery();
  const create = trpc.games.create.useMutation({
    onSuccess: ({ id }) => navigate(`/games/${id}`),
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">My Games</h1>
        <button
          type="button"
          onClick={() => create.mutate()}
          disabled={create.isPending}
          className="ml-auto rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'Create game'}
        </button>
      </div>
      {create.isError && (
        <p className="mt-2 text-sm text-red-700">
          Couldn&apos;t create a game. Try again.
        </p>
      )}

      {games.isPending && <p className="mt-6 text-neutral-600">Loading…</p>}
      {games.isError && (
        <p className="mt-6 text-red-700">Couldn&apos;t load your games.</p>
      )}
      {games.data?.length === 0 && (
        <p className="mt-6 text-neutral-600">No games yet.</p>
      )}
      {!!games.data?.length && (
        <ul className="mt-6 divide-y divide-neutral-200 border-y border-neutral-200">
          {games.data.map((game) => (
            <li key={game.id}>
              <Link
                to={`/games/${game.id}`}
                className="flex items-center gap-3 px-2 py-3 hover:bg-neutral-50"
              >
                <span
                  className={`font-medium ${game.name ? '' : 'text-neutral-500 italic'}`}
                >
                  {game.name || 'Untitled game'}
                </span>
                <span className="ml-auto">
                  <PlayableBadge playable={game.readiness.ready} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
