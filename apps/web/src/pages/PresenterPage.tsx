import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TRPCClientError } from '@trpc/client';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { canTake, currentQuestion, type HostAction } from 'game';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { type RouterOutputs, trpc } from '@/lib/trpc';

type PresenterSession = RouterOutputs['sessions']['get'];

/**
 * The host's view of a session: every clue and the connection, whether or
 * not the room has seen them yet, the controls that reveal them, and the
 * explanation, which only the host ever sees.
 */
export default function PresenterPage() {
  const { sessionId = '' } = useParams();
  const session = trpc.sessions.get.useQuery({ id: sessionId });

  if (session.isPending) return <p className="text-neutral-600">Loading…</p>;
  if (session.isError) {
    return (
      <p>
        No such session.{' '}
        <Link to="/" className="underline">
          Back to My Games
        </Link>
      </p>
    );
  }
  return <Presenter session={session.data} />;
}

/** What to tell the host when an action didn't happen. */
function refusal(error: unknown) {
  // The server says why it refused, as when signed out; an error with no
  // code never reached it
  if (error instanceof TRPCClientError && error.data?.code) {
    return error.message;
  }
  return "Couldn't reach the server, so nothing changed. Try again.";
}

function Presenter({ session }: { session: PresenterSession }) {
  const utils = trpc.useUtils();
  const act = trpc.sessions.act.useMutation();
  const [error, setError] = useState<string | null>(null);
  const { snapshot, settings, state } = session;
  const round = snapshot.rounds[state.round]!;
  const question = currentQuestion(snapshot, state);
  const { clues, connection, explanation } = question.content;

  const can = (action: HostAction) =>
    !act.isPending && canTake(snapshot, settings, state, action);

  // Only what the server returns is shown: an action counts once it's saved
  async function take(action: HostAction) {
    setError(null);
    try {
      const next = await act.mutateAsync({ id: session.id, action });
      utils.sessions.get.setData({ id: session.id }, (cached) =>
        cached ? { ...cached, state: next } : cached,
      );
    } catch (failure) {
      setError(refusal(failure));
      void utils.sessions.get.invalidate({ id: session.id });
    }
  }

  return (
    <>
      <p className="text-sm">
        <Link
          to={session.gameId ? `/games/${session.gameId}` : '/'}
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {session.gameId ? session.gameName || 'Untitled game' : 'My Games'}
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-2xl font-semibold">
          Round {state.round + 1}: {ROUND_TYPE_LABELS[round.type]}
        </h1>
        <p className="text-neutral-600">
          Question {state.question + 1} of {round.questions.length} ·{' '}
          {question.codename}
        </p>
      </div>

      <ol aria-label="Clues" className="mt-6 grid gap-3 sm:grid-cols-4">
        {clues.map((clue, index) => (
          <li key={index}>
            <Revealable revealed={index < state.cluesRevealed}>
              <span className="text-xs text-neutral-500">Clue {index + 1}</span>
              <span className="text-lg font-medium">{clue.text}</span>
            </Revealable>
          </li>
        ))}
      </ol>

      <section aria-labelledby="connection" className="mt-3">
        <Revealable revealed={state.connectionRevealed}>
          <h2 id="connection" className="text-xs text-neutral-500">
            Connection
          </h2>
          <span className="text-lg font-semibold">{connection}</span>
        </Revealable>
      </section>
      <section
        aria-labelledby="explanation"
        className="mt-3 rounded-md bg-amber-50 p-3"
      >
        <div className="flex items-baseline gap-2 text-xs text-neutral-600">
          <h2 id="explanation">Explanation</h2>
          <span className="inline-flex items-center gap-1">
            <EyeOff className="size-3.5" aria-hidden />
            Only you see this
          </span>
        </div>
        {explanation.trim() ? (
          <p className="mt-1">{explanation}</p>
        ) : (
          <p className="mt-1 text-neutral-500">No explanation</p>
        )}
      </section>

      <div className="mt-6 flex flex-wrap gap-2">
        <Control
          primary
          enabled={can({ type: 'REVEAL_CLUE' })}
          onClick={() => take({ type: 'REVEAL_CLUE' })}
        >
          Reveal next clue
        </Control>
        <Control
          enabled={can({ type: 'REVEAL_CONNECTION' })}
          onClick={() => take({ type: 'REVEAL_CONNECTION' })}
        >
          Reveal connection
        </Control>
        <Control
          enabled={can({ type: 'NEXT_QUESTION' })}
          onClick={() => take({ type: 'NEXT_QUESTION' })}
        >
          Next question
        </Control>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

/** Something the host always sees, marked by whether the room has too. */
function Revealable({
  revealed,
  children,
}: {
  revealed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex h-full flex-col gap-1 rounded-md border p-3 ${
        revealed
          ? 'border-neutral-900 bg-white'
          : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-500'
      }`}
    >
      {children}
      <span className="mt-auto inline-flex items-center gap-1 pt-1 text-xs">
        {revealed ? (
          <>
            <Eye className="size-3.5" aria-hidden />
            Revealed
          </>
        ) : (
          <>
            <EyeOff className="size-3.5" aria-hidden />
            Hidden
          </>
        )}
      </span>
    </div>
  );
}

function Control({
  primary = false,
  enabled,
  onClick,
  children,
}: {
  primary?: boolean;
  enabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!enabled}
      className={`rounded-md px-4 py-2 disabled:opacity-40 ${
        primary
          ? 'bg-neutral-900 text-white hover:bg-neutral-700 disabled:hover:bg-neutral-900'
          : 'border border-neutral-300 hover:bg-neutral-100 disabled:hover:bg-transparent'
      }`}
    >
      {children}
    </button>
  );
}
