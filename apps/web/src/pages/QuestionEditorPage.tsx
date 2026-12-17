import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import {
  type ConnectionsContent,
  type Difficulty,
  type MissingVowelsContent,
  type QuestionContent,
  type SequencesContent,
  type SupportedRoundType,
  type TypedContent,
  type WallContent,
} from 'game';
import { ConnectionsFields } from '@/components/ConnectionsFields';
import { MissingVowelsFields } from '@/components/MissingVowelsFields';
import { PlayableBadge } from '@/components/PlayableBadge';
import { SaveIndicator } from '@/components/SaveIndicator';
import { SequencesFields } from '@/components/SequencesFields';
import { WallFields } from '@/components/WallFields';
import { useAutosave } from '@/hooks/useAutosave';
import { autosaveRefusal } from '@/lib/autosaveRefusal';
import { type BackTo, backToFrom } from '@/lib/backTo';
import { trpc } from '@/lib/trpc';
import { DIFFICULTY_LABELS } from '@/lib/questionLabels';

/**
 * What the editor changes and saves, whether or not it's playable yet, with
 * the round type, which never changes, so the content narrows on it.
 */
type QuestionFields = { difficulty: Difficulty | null } & TypedContent;

/** What each round type's question needs to be Ready, under its heading. */
const READY_WHEN: Record<SupportedRoundType, string> = {
  CONNECTIONS: 'Connections · Ready once it has 4 clues and a connection',
  SEQUENCES: 'Sequences · Ready once it has 3 clues, a 4th item and a rule',
  WALL: 'Connecting Wall · Ready once it has 4 groups, each with 4 clues and a connection, and no two clues are the same',
  MISSING_VOWELS:
    'Missing Vowels · Ready once it has a category and a phrase, and every phrase has a puzzle that fits it',
};

/** Edits one of the author's questions, of any round type, saving as they type. */
export default function QuestionEditorPage() {
  const { questionId = '' } = useParams();
  // Opened from a game, it leads back there; otherwise to the bank
  const backTo = backToFrom(useLocation().state) ?? {
    path: '/questions',
    label: 'My Question Bank',
  };
  const question = trpc.questions.get.useQuery({ id: questionId });

  if (question.isPending) return <p className="text-neutral-600">Loading…</p>;
  // One that fails only when it's read again leaves the edits here be
  if (!question.data) {
    return (
      <p>
        No such question.{' '}
        <Link to={backTo.path} className="underline">
          Back to {backTo.label}
        </Link>
      </p>
    );
  }

  const { id, codename, playable, ...initialFields } = question.data;
  // Keyed by question, so opening another starts from its own fields
  return (
    <Editor
      key={id}
      id={id}
      backTo={backTo}
      codename={codename}
      initialPlayable={playable}
      initialFields={initialFields}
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

  async function saveFields({ difficulty, content }: QuestionFields) {
    // Before the save, so reopening the question here, even while this
    // save is under way, starts from this edit and can't save over it
    utils.questions.get.setData({ id }, (cached) =>
      cached ? ({ ...cached, difficulty, content } as typeof cached) : cached,
    );
    const saved = await save.mutateAsync({ id, difficulty, content });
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

  // The content stays of the question's own round type, which never changes
  function updateContent<Content extends QuestionContent>(
    update: (content: Content) => Content,
  ) {
    setFields(
      (current) =>
        ({
          ...current,
          content: update(current.content as Content),
        }) as QuestionFields,
    );
  }

  /** The fields of the question's own round type. */
  function contentFields() {
    switch (fields.roundType) {
      case 'CONNECTIONS':
        return (
          <ConnectionsFields
            content={fields.content}
            onChange={(change) =>
              updateContent<ConnectionsContent>((content) => ({
                ...content,
                ...change,
              }))
            }
          />
        );
      case 'SEQUENCES':
        return (
          <SequencesFields
            content={fields.content}
            onChange={(change) =>
              updateContent<SequencesContent>((content) => ({
                ...content,
                ...change,
              }))
            }
          />
        );
      case 'WALL':
        return (
          <WallFields
            content={fields.content}
            onChange={(update) => updateContent<WallContent>(update)}
          />
        );
      case 'MISSING_VOWELS':
        return (
          <MissingVowelsFields
            content={fields.content}
            onChange={(update) => updateContent<MissingVowelsContent>(update)}
          />
        );
      default: {
        // A round type joining SUPPORTED_ROUND_TYPES needs its fields here
        const unhandled: never = fields;
        return unhandled;
      }
    }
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
        {READY_WHEN[fields.roundType]}
      </p>

      <form className="mt-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
        {contentFields()}

        {/* A wall has an explanation for each group instead, in its own fields */}
        {fields.roundType !== 'WALL' && (
          <div>
            <label htmlFor="explanation" className="block font-medium">
              Explanation{' '}
              <span className="font-normal text-neutral-600">(optional)</span>
            </label>
            <p id="explanation-hint" className="text-sm text-neutral-600">
              A note for you as quizmaster, such as why the answer is right.
              You&apos;ll see it in the Quizmaster view; the audience never
              will.
            </p>
            <textarea
              id="explanation"
              aria-describedby="explanation-hint"
              value={fields.content.explanation}
              onChange={(e) => {
                const explanation = e.target.value;
                updateContent<
                  ConnectionsContent | SequencesContent | MissingVowelsContent
                >((content) => ({ ...content, explanation }));
              }}
              maxLength={2000}
              rows={3}
              className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
            />
          </div>
        )}

        <div>
          <label htmlFor="difficulty" className="block font-medium">
            Difficulty
          </label>
          <div className="relative mt-1 w-fit">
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
      </form>
    </>
  );
}
