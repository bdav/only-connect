import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Eye, EyeOff, Plus } from 'lucide-react';
import {
  SUPPORTED_ROUND_TYPES,
  gameReadiness,
  playsInSessions,
  sessionLeavesOut,
  sessionRounds,
  type GameReadiness,
  type SessionTeams,
  type SupportedRoundType,
} from 'game';
import { type BankQuestion, BankPicker } from '@/components/BankPicker';
import { GameSessions } from '@/components/GameSessions';
import { ModalDialog } from '@/components/ModalDialog';
import { PlayableBadge } from '@/components/PlayableBadge';
import { SaveIndicator } from '@/components/SaveIndicator';
import { SlideOpen } from '@/components/SlideOpen';
import { SortableQuestions } from '@/components/SortableQuestions';
import { TeamSetup } from '@/components/TeamSetup';
import { useAutosave } from '@/hooks/useAutosave';
import { autosaveRefusal } from '@/lib/autosaveRefusal';
import { type BackTo } from '@/lib/backTo';
import { QUESTION_OF_TYPE, ROUND_TYPE_LABELS } from '@/lib/questionLabels';
import { trpc } from '@/lib/trpc';

/** A round as it's edited. `key` is for React only and never saved. */
type DraftRound = {
  key: string;
  type: SupportedRoundType;
  questionIds: string[];
};

/** What the builder changes and saves, whether or not it's Ready yet. */
type GameDraft = { name: string; rounds: DraftRound[] };

let nextKey = 0;
const roundKey = () => `round-${nextKey++}`;

/** Builds one of the author's games from rounds of questions, saving as they go. */
export default function GameBuilderPage() {
  const { gameId = '' } = useParams();
  const game = trpc.games.get.useQuery({ id: gameId });
  const bank = trpc.questions.list.useQuery();

  if (game.isPending || bank.isPending) {
    return <p className="text-neutral-600">Loading…</p>;
  }
  // One that fails only when it's read again leaves the edits here be
  if (!game.data) {
    return (
      <p>
        No such game.{' '}
        <Link to="/" className="underline">
          Back to My Games
        </Link>
      </p>
    );
  }
  if (!bank.data) {
    return <p className="text-red-700">Couldn&apos;t load your questions.</p>;
  }

  // Every question in a game is in its author's bank; the bank's copy is
  // the fresher, as it's refetched once a question is edited
  const questions = new Map<string, BankQuestion>(
    game.data.rounds.flatMap((round) =>
      round.questions.map((question) => [question.id, question] as const),
    ),
  );
  for (const question of bank.data) questions.set(question.id, question);

  // Keyed by game, so opening another starts from its own draft
  return (
    <Builder
      key={game.data.id}
      id={game.data.id}
      questions={questions}
      initialDraft={{
        name: game.data.name,
        rounds: game.data.rounds.map((round) => ({
          key: roundKey(),
          // Saving only takes supported types, so a saved round is one
          type: round.type as SupportedRoundType,
          questionIds: round.questions.map((question) => question.id),
        })),
      }}
    />
  );
}

function Builder({
  id,
  questions,
  initialDraft,
}: {
  id: string;
  questions: Map<string, BankQuestion>;
  initialDraft: GameDraft;
}) {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState(initialDraft);
  const [refusal, setRefusal] = useState<string | null>(null);
  // A title gives a question away, so titles show only when asked
  const [showTitles, setShowTitles] = useState(false);
  // The round whose bank picker is open, by key
  const [picking, setPicking] = useState<string | null>(null);
  const bankToggles = useRef(new Map<string, HTMLButtonElement>());
  // A question created here that the game hasn't saved with yet, by codename
  const [notInGame, setNotInGame] = useState<string | null>(null);
  // The draft as last rendered, for an edit made after waiting on the server
  const latestDraft = useRef(draft);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);
  const save = trpc.games.save.useMutation();
  const createQuestion = trpc.questions.create.useMutation();
  const startSession = trpc.sessions.start.useMutation();
  // Not cached once left, as playing one changes what it says
  const sessions = trpc.sessions.list.useQuery({ gameId: id }, { gcTime: 0 });
  const [startFailure, setStartFailure] = useState<string | null>(null);
  const [settingUpTeams, setSettingUpTeams] = useState(false);
  // From the save before it until the presenter opens, so it starts once
  const [starting, setStarting] = useState(false);

  const questionsIn = (ids: string[]) =>
    ids.flatMap((questionId) => questions.get(questionId) ?? []);
  const shownRounds = draft.rounds.map(({ type, questionIds }) => ({
    type,
    questions: questionsIn(questionIds),
  }));
  const readiness = gameReadiness(shownRounds);
  // A session plays what's Ready and leaves out the rest
  const canStart = sessionRounds(shownRounds).length > 0;
  const backTo: BackTo = {
    path: `/games/${id}`,
    label: draft.name.trim() || 'Untitled game',
  };

  async function saveDraft(saving: GameDraft) {
    const rounds = saving.rounds.map(({ type, questionIds }) => ({
      type,
      questionIds,
    }));
    // Before the save, so reopening the game here, even while this save is
    // under way, starts from this edit and can't save over it
    utils.games.get.setData({ id }, (cached) => {
      if (!cached) return cached;
      const shown = rounds.map((round) => ({
        type: round.type,
        questions: questionsIn(round.questionIds),
      }));
      return {
        ...cached,
        name: saving.name,
        rounds: shown,
        readiness: gameReadiness(shown),
      };
    });
    await save.mutateAsync({ id, name: saving.name, rounds });
    setNotInGame(null);
    void utils.games.list.invalidate();
  }

  function shouldRetry(error: unknown) {
    const refusal = autosaveRefusal(error, 'game');
    setRefusal(refusal);
    return refusal === null;
  }

  const { status } = useAutosave(draft, saveDraft, { shouldRetry });

  function updateRound(key: string, change: Partial<DraftRound>) {
    setDraft((current) => ({
      ...current,
      rounds: current.rounds.map((round) =>
        round.key === key ? { ...round, ...change } : round,
      ),
    }));
  }

  function addRound(type: SupportedRoundType) {
    setDraft((current) => ({
      ...current,
      rounds: [...current.rounds, { key: roundKey(), type, questionIds: [] }],
    }));
  }

  function removeRound(round: DraftRound, position: number) {
    const count = round.questionIds.length;
    if (
      count > 0 &&
      !window.confirm(
        `Remove round ${position} and its ${count === 1 ? 'question' : `${count} questions`} from this game? They stay in your bank.`,
      )
    ) {
      return;
    }
    setDraft((current) => ({
      ...current,
      rounds: current.rounds.filter((other) => other.key !== round.key),
    }));
  }

  async function createInRound(round: DraftRound) {
    let created;
    try {
      created = await createQuestion.mutateAsync({ roundType: round.type });
    } catch {
      return; // createQuestion.isError says so
    }
    // In the bank straight away, so the round can show it
    utils.questions.list.setData(undefined, (cached) =>
      cached
        ? [
            {
              id: created.id,
              codename: created.codename,
              title: null,
              roundType: round.type,
              difficulty: null,
              playable: false,
            },
            ...cached,
          ]
        : cached,
    );
    void utils.questions.list.invalidate();
    const current = latestDraft.current;
    const added = {
      ...current,
      rounds: current.rounds.map((other) =>
        other.key === round.key
          ? { ...other, questionIds: [...other.questionIds, created.id] }
          : other,
      ),
    };
    setDraft(added);
    // Saved before the question opens, as saving on leaving can't say if it
    // fails, and the question would be left out of the game unnoticed
    try {
      await saveDraft(added);
    } catch {
      setNotInGame(created.codename);
      return;
    }
    navigate(`/questions/${created.id}`, { state: { backTo } });
  }

  async function start(teams: SessionTeams) {
    setStartFailure(null);
    setStarting(true);
    // The session plays the game as saved, so the latest edit is saved first
    try {
      await saveDraft(latestDraft.current);
    } catch {
      setStartFailure(
        "Couldn't save the game, so the session hasn't started. Try again.",
      );
      setStarting(false);
      return;
    }
    try {
      const session = await startSession.mutateAsync({ gameId: id, ...teams });
      navigate(`/sessions/${session.id}`);
    } catch {
      setStartFailure("Couldn't start the session. Try again.");
      setStarting(false);
    }
  }

  return (
    <>
      <p className="text-sm">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          My Games
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label htmlFor="game-name" className="sr-only">
          Name
        </label>
        <input
          id="game-name"
          value={draft.name}
          onChange={(e) =>
            setDraft((current) => ({ ...current, name: e.target.value }))
          }
          placeholder="Untitled game"
          maxLength={200}
          className="min-w-0 flex-1 rounded-md border border-transparent px-2 py-1 text-2xl font-semibold hover:border-neutral-300 focus:border-neutral-300"
        />
        <PlayableBadge playable={readiness.ready} />
        <SaveIndicator status={status} refusal={refusal} />
        <button
          type="button"
          onClick={(event) => {
            event.currentTarget.focus();
            setStartFailure(null);
            setSettingUpTeams(true);
          }}
          disabled={!canStart || starting}
          aria-haspopup="dialog"
          className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
        >
          Start session
        </button>
      </div>
      {/* Whatever canStart becomes, so nothing typed or said in it is lost */}
      {settingUpTeams && (
        <ModalDialog
          title="Start a session"
          onClose={() => setSettingUpTeams(false)}
          busy={starting}
        >
          {/* Once the sessions are known: it starts from the latest's teams */}
          {sessions.isPending ? (
            <p className="mt-4 text-neutral-600">Loading…</p>
          ) : (
            <TeamSetup
              lastTeams={
                sessions.data?.[0]?.teams.map((team) => team.name) ?? []
              }
              leftOut={sessionLeavesOut(shownRounds)}
              onStart={(teams) => void start(teams)}
              onCancel={() => setSettingUpTeams(false)}
              starting={starting}
            />
          )}
          {startFailure && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {startFailure}
            </p>
          )}
        </ModalDialog>
      )}
      <ReadinessNote
        readiness={readiness}
        canStart={canStart}
        questions={questions}
        backTo={backTo}
      />

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={() => setShowTitles((shown) => !shown)}
          aria-pressed={showTitles}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100"
        >
          {showTitles ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
          {showTitles ? 'Hide titles' : 'Show titles'}
        </button>
      </div>

      {draft.rounds.length === 0 && (
        <p className="mt-2 text-neutral-600">
          No rounds yet. Add one to start.
        </p>
      )}
      <ol className="mt-2 space-y-6">
        {draft.rounds.map((round, index) => {
          const bankId = `${round.key}-bank`;
          const closeBank = () => {
            setPicking(null);
            bankToggles.current.get(round.key)?.focus();
          };
          return (
            <li
              key={round.key}
              className="rounded-lg border border-neutral-200 p-4"
            >
              <section aria-labelledby={`${round.key}-heading`}>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 id={`${round.key}-heading`} className="font-semibold">
                    Round {index + 1}: {ROUND_TYPE_LABELS[round.type]}
                  </h2>
                  <button
                    type="button"
                    onClick={() => removeRound(round, index + 1)}
                    className="ml-auto text-sm text-neutral-600 underline hover:text-neutral-900"
                  >
                    Remove round
                  </button>
                </div>
                {!playsInSessions(round.type) && (
                  <p className="mt-1 text-sm text-neutral-600">
                    Can&apos;t be played in a session yet, so starting one
                    leaves this round out.
                  </p>
                )}

                <div className="mt-3">
                  {round.questionIds.length === 0 ? (
                    <p className="text-sm text-neutral-600">
                      No questions yet.
                    </p>
                  ) : (
                    <SortableQuestions
                      roundType={round.type}
                      questions={questionsIn(round.questionIds)}
                      showTitles={showTitles}
                      backTo={backTo}
                      onReorder={(questionIds) =>
                        updateRound(round.key, { questionIds })
                      }
                      onRemove={(questionId) =>
                        updateRound(round.key, {
                          questionIds: round.questionIds.filter(
                            (other) => other !== questionId,
                          ),
                        })
                      }
                    />
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    ref={(toggle) => {
                      if (toggle) bankToggles.current.set(round.key, toggle);
                      else bankToggles.current.delete(round.key);
                    }}
                    type="button"
                    onClick={() =>
                      setPicking(picking === round.key ? null : round.key)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && picking === round.key) {
                        closeBank();
                      }
                    }}
                    aria-expanded={picking === round.key}
                    aria-controls={bankId}
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
                  >
                    {picking === round.key ? 'Hide bank' : 'Add from bank'}
                    <ChevronDown
                      className={`size-4 transition-transform ${picking === round.key ? 'rotate-180' : ''}`}
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void createInRound(round)}
                    disabled={createQuestion.isPending}
                    className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-50"
                  >
                    {createQuestion.isPending ? 'Creating…' : 'New question'}
                  </button>
                </div>
                <SlideOpen open={picking === round.key}>
                  <BankPicker
                    id={bankId}
                    type={round.type}
                    questions={questions}
                    inRound={round.questionIds}
                    showTitles={showTitles}
                    onAdd={(questionId) =>
                      updateRound(round.key, {
                        questionIds: [...round.questionIds, questionId],
                      })
                    }
                    onClose={closeBank}
                  />
                </SlideOpen>
              </section>
            </li>
          );
        })}
      </ol>
      {createQuestion.isError && (
        <p className="mt-2 text-sm text-red-700">
          Couldn&apos;t create a question. Try again.
        </p>
      )}
      {notInGame && (
        <p className="mt-2 text-sm text-red-700">
          {notInGame} is in your bank, but not yet saved in this game. Saving
          keeps trying.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {SUPPORTED_ROUND_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => addRound(type)}
            className="inline-flex items-center gap-1 rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700"
          >
            <Plus className="size-4" aria-hidden />
            Add a {ROUND_TYPE_LABELS[type]} round
          </button>
        ))}
      </div>

      {sessions.isError && (
        <p className="mt-10 text-sm text-red-700">
          Couldn&apos;t load this game&apos;s sessions.
        </p>
      )}
      {sessions.data && sessions.data.length > 0 && (
        <GameSessions sessions={sessions.data} />
      )}
    </>
  );
}

/**
 * Why a game isn't Ready yet, naming any incomplete questions, and any in a
 * round of another type, with what to do about them.
 */
function ReadinessNote({
  readiness,
  canStart,
  questions,
  backTo,
}: {
  readiness: GameReadiness;
  canStart: boolean;
  questions: Map<string, BankQuestion>;
  backTo: BackTo;
}) {
  if (readiness.empty) {
    return (
      <p className="mt-1 text-sm text-neutral-600">
        Ready once it has a question, and every question in it is Ready.
      </p>
    );
  }
  const idOf = new Map(
    [...questions.values()].map((question) => [question.codename, question.id]),
  );
  const linkTo = (codename: string) => (
    <Link
      to={`/questions/${idOf.get(codename)}`}
      state={{ backTo }}
      className="font-medium text-neutral-900 underline"
    >
      {codename}
    </Link>
  );
  const leavesOut = (count: number) =>
    canStart &&
    ` Starting a session now leaves ${count === 1 ? 'it' : 'them'} out.`;
  const { incomplete, outOfPlace } = readiness;
  return (
    <>
      {incomplete.length > 0 && (
        <p className="mt-1 text-sm text-neutral-600">
          Draft until{' '}
          {incomplete.length === 1 ? 'this question is' : 'these are'} finished:{' '}
          {incomplete.map((codename, index) => (
            <span key={codename}>
              {index > 0 && ', '}
              {linkTo(codename)}
            </span>
          ))}
          .{leavesOut(incomplete.length)}
        </p>
      )}
      {outOfPlace.map(({ codename, roundType }) => (
        <p key={codename} className="mt-1 text-sm text-neutral-600">
          {linkTo(codename)} is now {QUESTION_OF_TYPE[roundType]}: remove it
          here and add it to a {ROUND_TYPE_LABELS[roundType]} round.
          {leavesOut(1)}
        </p>
      ))}
    </>
  );
}
