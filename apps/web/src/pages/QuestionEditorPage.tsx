import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { type ConnectionsContent, type Difficulty } from 'game';
import { PlayableBadge } from '@/components/PlayableBadge';
import { SaveIndicator } from '@/components/SaveIndicator';
import { SortableClues } from '@/components/SortableClues';
import { useAutosave } from '@/hooks/useAutosave';
import { autosaveRefusal } from '@/lib/autosaveRefusal';
import { type BackTo, backToFrom } from '@/lib/backTo';
import { trpc } from '@/lib/trpc';
import { DIFFICULTY_LABELS } from '@/lib/questionLabels';

/** What the editor changes and saves, whether or not it's playable yet. */
type QuestionFields = {
  title: string;
  difficulty: Difficulty | null;
  content: ConnectionsContent;
};

/** Edits one of the author's Connections questions, saving as they type. */
export default function QuestionEditorPage() {
  const { questionId = '' } = useParams();
  // Opened from a game, it leads back there; otherwise to the bank
  const backTo = backToFrom(useLocation().state) ?? {
    path: '/questions',
    label: 'My Question Bank',
  };
  const question = trpc.questions.get.useQuery({ id: questionId });

  if (question.isPending) return <p className="text-neutral-600">Loading…</p>;
  if (question.isError) {
    return (
      <p>
        No such question.{' '}
        <Link to={backTo.path} className="underline">
          Back to {backTo.label}
        </Link>
      </p>
    );
  }

  // Keyed by question, so opening another starts from its own fields
  return (
    <Editor
      key={question.data.id}
      id={question.data.id}
      backTo={backTo}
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
  backTo,
  codename,
  initialPlayable,
  initialFields,
}: {
  id: string;
  backTo: BackTo;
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
    // Games show whether their questions are Ready
    void utils.games.list.invalidate();
  }

  function shouldRetry(error: unknown) {
    const refusal = autosaveRefusal(error, 'question');
    setRefusal(refusal);
    return refusal === null;
  }

  const status = useAutosave(fields, saveFields, { shouldRetry });

  function setContent(change: Partial<ConnectionsContent>) {
    setFields((current) => ({
      ...current,
      content: { ...current.content, ...change },
    }));
  }

  return (
    <>
      <p className="text-sm">
        <Link
          to={backTo.path}
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {backTo.label}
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
          <SortableClues
            clues={fields.content.clues}
            onChange={(clues) => setContent({ clues })}
          />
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
          <p id="explanation-hint" className="text-sm text-neutral-600">
            A note for you as quizmaster, such as why the answer is right.
            You&apos;ll see it in the Quizmaster view; the audience never will.
          </p>
          <textarea
            id="explanation"
            aria-describedby="explanation-hint"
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
