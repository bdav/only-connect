import { useState, type FormEvent } from 'react';
import {
  CUSTOM_DEFAULT_SETTINGS,
  TEAM_NAME_MAX,
  sessionTeamsSchema,
  type GameSettings,
  type SessionTeams,
} from 'game';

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

/**
 * Sets up a session's teams before it starts: playing together as one
 * team, or two teams competing, and their names, starting from the teams
 * that last played the game, if any. Tracked players come in
 * milestone 8.
 */
export function TeamSetup({
  lastTeams,
  onStart,
  onCancel,
  starting,
}: {
  /** The names of the game's latest session's teams, none before there's one */
  lastTeams: string[];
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
    <form
      aria-label="Teams"
      onSubmit={submit}
      className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4"
    >
      <fieldset>
        <legend className="font-semibold">How will the room play?</legend>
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

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={problem !== null || starting}
          className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
        >
          {starting ? 'Starting…' : 'Start'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-4 py-2 text-neutral-700 hover:bg-neutral-100"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
