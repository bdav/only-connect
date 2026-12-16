import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { SUPPORTED_ROUND_TYPES } from 'game';
import { MaskedTitle } from '@/components/MaskedTitle';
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
  // A title gives a question away, so titles show only when asked
  const [showTitles, setShowTitles] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">My Question Bank</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {SUPPORTED_ROUND_TYPES.map((roundType) => (
            <button
              key={roundType}
              type="button"
              onClick={() => create.mutate({ roundType })}
              disabled={create.isPending}
              className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {create.isPending && create.variables?.roundType === roundType
                ? 'Creating…'
                : `New ${ROUND_TYPE_LABELS[roundType]} question`}
            </button>
          ))}
        </div>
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
      {!!questions.data?.length && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-neutral-300 text-sm text-neutral-600">
              <tr>
                <th className="px-2 py-2 font-medium">Codename</th>
                <th className="px-2 py-2 font-medium">
                  <span className="inline-flex items-center gap-1">
                    Title
                    <button
                      type="button"
                      onClick={() => setShowTitles((shown) => !shown)}
                      aria-label={showTitles ? 'Hide titles' : 'Show titles'}
                      aria-pressed={showTitles}
                      className="rounded p-1 hover:bg-neutral-100"
                    >
                      {showTitles ? (
                        <EyeOff className="size-4" aria-hidden />
                      ) : (
                        <Eye className="size-4" aria-hidden />
                      )}
                    </button>
                  </span>
                </th>
                <th className="px-2 py-2 font-medium">Round</th>
                <th className="px-2 py-2 font-medium">Difficulty</th>
                <th className="px-2 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {questions.data.map((question) => (
                <tr
                  key={question.id}
                  onClick={() => navigate(`/questions/${question.id}`)}
                  className="cursor-pointer hover:bg-neutral-50"
                >
                  <td className="px-2 py-3 font-medium">
                    <Link to={`/questions/${question.id}`}>
                      {question.codename}
                    </Link>
                  </td>
                  <td className="px-2 py-3 text-neutral-600">
                    {/* Shortened past this, as a wall's four connections run long */}
                    <span className="flex max-w-72">
                      <MaskedTitle
                        title={question.title}
                        roundType={question.roundType}
                        codename={question.codename}
                        showAll={showTitles}
                      />
                    </span>
                  </td>
                  <td className="px-2 py-3 text-neutral-600">
                    {ROUND_TYPE_LABELS[question.roundType]}
                  </td>
                  <td className="px-2 py-3 text-neutral-600">
                    {question.difficulty &&
                      DIFFICULTY_LABELS[question.difficulty]}
                  </td>
                  <td className="px-2 py-3">
                    <PlayableBadge playable={question.playable} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
