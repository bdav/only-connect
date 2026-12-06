import { ROUND_TYPES } from 'game';
import { trpc } from '@/lib/trpc';

/** A placeholder until #3's My Games: proves the web app reaches the API. */
export default function HomePage() {
  const health = trpc.healthCheck.useQuery();

  const status = health.isPending
    ? 'checking…'
    : health.isError
      ? 'unreachable'
      : 'healthy';

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-3xl font-semibold">only-connect</h1>
      <p className="mt-4">API: {status}</p>
      {health.data && (
        <p className="mt-1 text-sm text-neutral-600">
          The API knows {health.data.roundTypes.length} round types.
        </p>
      )}
      <ul className="mt-6 list-disc pl-6">
        {ROUND_TYPES.map((roundType) => (
          <li key={roundType}>{roundType}</li>
        ))}
      </ul>
    </main>
  );
}
