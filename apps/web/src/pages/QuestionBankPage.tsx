import { Link, useNavigate } from 'react-router-dom';
import { PlayableBadge } from '@/components/PlayableBadge';
import { trpc } from '@/lib/trpc';
import { DIFFICULTY_LABELS, ROUND_TYPE_LABELS } from '@/lib/questionLabels';

/** The signed-in author's own questions, last edited first. */
export default function QuestionBankPage() {
  const navigate = useNavigate();
  const questions = trpc.questions.list.useQuery();
  const create = trpc.questions.create.useMutation({
    onSuccess: ({ id }) => navigate(`/questions/${id}`),
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">My Question Bank</h1>
        <button
          type="button"
          onClick={() => create.mutate({ roundType: 'CONNECTIONS' })}
          disabled={create.isPending}
          className="ml-auto rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'New Connections question'}
        </button>
      </div>
      {create.isError && (
        <p className="mt-2 text-sm text-red-700">
          Couldn&apos;t create a question. Try again.
        </p>
      )}

      {questions.isPending && <p className="mt-6 text-neutral-600">Loading…</p>}
      {questions.isError && (
        <p className="mt-6 text-red-700">Couldn&apos;t load your questions.</p>
      )}
      {questions.data?.length === 0 && (
        <p className="mt-6 text-neutral-600">No questions yet.</p>
      )}
      <ul className="mt-6 divide-y divide-neutral-200 border-y border-neutral-200">
        {questions.data?.map((question) => (
          <li key={question.id}>
            <Link
              to={`/questions/${question.id}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3 hover:bg-neutral-50"
            >
              <span className="font-medium">{question.codename}</span>
              <span className="text-neutral-600">
                {question.title ?? 'Untitled'}
              </span>
              <span className="ml-auto text-sm text-neutral-600">
                {ROUND_TYPE_LABELS[question.roundType]}
                {question.difficulty &&
                  ` · ${DIFFICULTY_LABELS[question.difficulty]}`}
              </span>
              <PlayableBadge playable={question.playable} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
