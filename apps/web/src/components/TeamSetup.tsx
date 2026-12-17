import { useId, useState, type FormEvent } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  CUSTOM_DEFAULT_SETTINGS,
  TEAM_NAME_MAX,
  sessionTeamsSchema,
  type GameSettings,
  type LeftOut,
  type SessionTeams,
} from 'game';
import { QUESTION_OF_TYPE } from '@/lib/questionLabels';

type Competition = GameSettings['competition'];

const CHOICES: { competition: Competition; label: string }[] = [
  { competition: 'COOPERATIVE', label: 'Together, as one team' },
  { competition: 'COMPETITIVE', label: 'Against each other, as two teams' },
];

/** Names to start from, one per team, so a casual game can start at once. */
const SUGGESTED: Record<Competition, string[]> = {
  COOPERATIVE: ['Everyone'],
  COMPETITIVE: ['Team 1', 'Team 2'],
};

/** Why a session leaves a question out, as the host reads it. */
const why = (left: LeftOut) =>
  left.why === 'OUT_OF_PLACE'
    ? `now ${QUESTION_OF_TYPE[left.roundType]}`
    : 'not Ready yet';

/**
 * Sets up a session's teams before it starts: playing together as one
 * team, or two teams competing, and their names, starting from the teams
 * that last played the game, if any, and names any questions it will leave
 * out, without stopping it starting. Tracked players come in milestone 8.
 */
export function TeamSetup({
  lastTeams,
  leftOut,
  onStart,
  onCancel,
  starting,
}: {
  /** The names of the game's latest session's teams, none before there's one */
  lastTeams: string[];
  /** What starting now leaves out, as the engine's `sessionLeavesOut` says */
  leftOut: LeftOut[];
  onStart: (teams: SessionTeams) => void;
  onCancel: () => void;
  starting: boolean;
}) {
  const [competition, setCompetition] = useState<Competition>(() => {
    if (lastTeams.length === 0) return CUSTOM_DEFAULT_SETTINGS.competition;
    return lastTeams.length === 1 ? 'COOPERATIVE' : 'COMPETITIVE';
  });
  const [names, setNames] = useState(() =>
    lastTeams.length === 0
      ? SUGGESTED
      : { ...SUGGESTED, [competition]: lastTeams },
  );
  const shown = names[competition];
  const leftOutId = useId();
  const leftOutHeadingId = useId();
  // The server's own check, so the form never offers what it would refuse
  const checked = sessionTeamsSchema.safeParse({
    competition,
    teamNames: shown,
  });
  const problem = checked.success ? null : checked.error.issues[0]!.message;

  function rename(index: number, name: string) {
    setNames((current) => ({
      ...current,
      [competition]: current[competition].map((old, at) =>
        at === index ? name : old,
      ),
    }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!checked.success || starting) return;
    onStart(checked.data);
  }

  return (
    <form aria-label="Teams" onSubmit={submit} className="mt-4">
      <fieldset>
        <legend className="font-medium">How will the room play?</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {CHOICES.map((choice) => (
            <label
              key={choice.competition}
              className="inline-flex items-center gap-2"
            >
              <input
                type="radio"
                name="competition"
                value={choice.competition}
                checked={competition === choice.competition}
                onChange={() => setCompetition(choice.competition)}
              />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 flex flex-wrap gap-4">
        {shown.map((name, index) => {
          const id = `team-name-${index}`;
          return (
            <div key={index} className="flex flex-col gap-1">
              <label htmlFor={id} className="text-sm text-neutral-600">
                {shown.length === 1 ? 'Team name' : `Team ${index + 1}`}
              </label>
              <input
                id={id}
                value={name}
                onChange={(e) => rename(index, e.target.value)}
                maxLength={TEAM_NAME_MAX}
                className="rounded-md border border-neutral-300 bg-white px-2 py-1"
              />
            </div>
          );
        })}
      </div>
      {problem && <p className="mt-2 text-sm text-red-700">{problem}</p>}
      {/* Amber, not red: it informs, and doesn't stop the start */}
      {leftOut.length > 0 && (
        <div
          id={leftOutId}
          role="note"
          aria-labelledby={leftOutHeadingId}
          className="mt-4 flex gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-amber-700"
            aria-hidden
          />
          <p>
            <strong id={leftOutHeadingId} className="font-semibold">
              Left out of this session
            </strong>
            :{' '}
            {leftOut.map((left) => `${left.codename}, ${why(left)}`).join('; ')}
            .
          </p>
        </div>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={starting}
          className="rounded-md px-4 py-2 text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          // Read out with it, so it's heard before starting
          aria-describedby={leftOut.length > 0 ? leftOutId : undefined}
          disabled={problem !== null || starting}
          className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
        >
          {starting ? 'Starting…' : 'Start playing'}
        </button>
      </div>
    </form>
  );
}
