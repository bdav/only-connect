import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown } from 'lucide-react';
import { TRPCClientError } from '@trpc/client';
import { type ConnectionsContent, type Difficulty } from 'game';
import { PlayableBadge } from '@/components/PlayableBadge';
import { type AutosaveStatus, useAutosave } from '@/hooks/useAutosave';
import { trpc } from '@/lib/trpc';
import { DIFFICULTY_LABELS } from '@/lib/questionLabels';

/** What the editor changes and saves, whether or not it's playable yet. */
const MOVE_BUTTON =
  'flex size-8 items-center justify-center rounded-md border border-neutral-300 hover:bg-neutral-100';

type QuestionFields = {
  title: string;
  difficulty: Difficulty | null;
  content: ConnectionsContent;
};

/** Edits one of the author's Connections questions, saving as they type. */
export default function QuestionEditorPage() {
  const { questionId = '' } = useParams();
  const question = trpc.questions.get.useQuery({ id: questionId });

  if (question.isPending) return <p className="text-neutral-600">Loading…</p>;
  if (question.isError) {
    return (
      <p>
        No such question.{' '}
        <Link to="/questions" className="underline">
          Back to My Question Bank
        </Link>
      </p>
    );
  }

  // Keyed by question, so opening another starts from its own fields
  return (
    <Editor
      key={question.data.id}
      id={question.data.id}
      codename={question.data.codename}
      initialPlayable={question.data.playable}
      initialFields={{
        title: question.data.title ?? '',
        difficulty: question.data.difficulty,
        content: question.data.content,
      }}
    />
  );
}

function Editor({
  id,
  codename,
  initialPlayable,
  initialFields,
}: {
  id: string;
  codename: string;
  initialPlayable: boolean;
  initialFields: QuestionFields;
}) {
  const utils = trpc.useUtils();
  const [fields, setFields] = useState(initialFields);
  const [playable, setPlayable] = useState(initialPlayable);
  const [refusal, setRefusal] = useState<string | null>(null);
  const save = trpc.questions.save.useMutation();

  async function saveFields(saving: QuestionFields) {
    // Before the save, so reopening the question here, even while this
    // save is under way, starts from this edit and can't save over it
    utils.questions.get.setData({ id }, (cached) =>
      cached ? { ...cached, ...saving } : cached,
    );
    const saved = await save.mutateAsync({ id, ...saving });
    setPlayable(saved.playable);
    utils.questions.get.setData({ id }, (cached) =>
      cached ? { ...cached, playable: saved.playable } : cached,
    );
    void utils.questions.list.invalidate();
  }

  // Being signed out, or the question gone, won't mend by retrying
  function shouldRetry(error: unknown) {
    const code = error instanceof TRPCClientError ? error.data?.code : null;
    if (code === 'UNAUTHORIZED') {
      setRefusal(
        "You've been signed out. Sign in again in another tab, then keep editing here.",
      );
      return false;
    }
    if (code === 'NOT_FOUND' || code === 'BAD_REQUEST') {
      setRefusal(
        "This question can't be saved. Copy anything you need, then reload.",
      );
      return false;
    }
    return true;
  }

  const status = useAutosave(fields, saveFields, { shouldRetry });

  function setContent(change: Partial<ConnectionsContent>) {
    setFields((current) => ({
      ...current,
      content: { ...current.content, ...change },
    }));
  }

  function setClue(index: number, text: string) {
    setContent({
      clues: fields.content.clues.map((clue, at) =>
        at === index ? { ...clue, text } : clue,
      ),
    });
  }

  function moveClue(from: number, to: number) {
    const clues = [...fields.content.clues];
    [clues[from], clues[to]] = [clues[to]!, clues[from]!];
    setContent({ clues });
  }

  return (
    <>
      <p className="text-sm">
        <Link
          to="/questions"
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          My Question Bank
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{codename}</h1>
        <PlayableBadge playable={playable} />
        <SaveIndicator status={status} refusal={refusal} />
      </div>
      <p className="mt-1 text-sm text-neutral-600">
        Connections · Ready once it has 4 clues and a connection
      </p>

      <form className="mt-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
        <fieldset className="space-y-2">
          <legend className="font-medium">
            Clues, in the order they&apos;re revealed
          </legend>
          {fields.content.clues.map((clue, index) => (
            <div key={index} className="flex items-center gap-2">
              <label
                htmlFor={`clue-${index}`}
                className="w-14 text-sm text-neutral-600"
              >
                Clue {index + 1}
              </label>
              <input
                id={`clue-${index}`}
                value={clue.text}
                onChange={(e) => setClue(index, e.target.value)}
                maxLength={500}
                className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2"
              />
              {/* No way up from the first or down from the last: a blank
                  keeps the other buttons in line */}
              {index > 0 ? (
                <button
                  type="button"
                  aria-label={`Move clue ${index + 1} up`}
                  onClick={() => moveClue(index, index - 1)}
                  className={MOVE_BUTTON}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </button>
              ) : (
                <span className="w-8" />
              )}
              {index < fields.content.clues.length - 1 ? (
                <button
                  type="button"
                  aria-label={`Move clue ${index + 1} down`}
                  onClick={() => moveClue(index, index + 1)}
                  className={MOVE_BUTTON}
                >
                  <ArrowDown className="size-4" aria-hidden />
                </button>
              ) : (
                <span className="w-8" />
              )}
            </div>
          ))}
        </fieldset>

        <div>
          <label htmlFor="connection" className="block font-medium">
            Connection
          </label>
          <input
            id="connection"
            value={fields.content.connection}
            onChange={(e) => setContent({ connection: e.target.value })}
            maxLength={500}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="explanation" className="block font-medium">
            Explanation{' '}
            <span className="font-normal text-neutral-600">(optional)</span>
          </label>
          <textarea
            id="explanation"
            value={fields.content.explanation}
            onChange={(e) => setContent({ explanation: e.target.value })}
            maxLength={2000}
            rows={3}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
          />
        </div>

        <div className="flex flex-wrap gap-6">
          <div className="min-w-60 flex-1">
            <label htmlFor="title" className="block font-medium">
              Title{' '}
              <span className="font-normal text-neutral-600">
                (private, optional)
              </span>
            </label>
            <input
              id="title"
              value={fields.title}
              onChange={(e) =>
                setFields((current) => ({ ...current, title: e.target.value }))
              }
              maxLength={200}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="difficulty" className="block font-medium">
              Difficulty
            </label>
            <div className="relative mt-1">
              <select
                id="difficulty"
                value={fields.difficulty ?? ''}
                onChange={(e) =>
                  setFields((current) => ({
                    ...current,
                    difficulty: (e.target.value || null) as Difficulty | null,
                  }))
                }
                className="appearance-none rounded-md border border-neutral-300 bg-white py-2 pr-10 pl-3"
              >
                <option value="">Not set</option>
                {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-neutral-500"
                aria-hidden
              />
            </div>
          </div>
        </div>
      </form>
    </>
  );
}

/** Quiet while things are fine; plain to see when saving has failed. */
function SaveIndicator({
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
