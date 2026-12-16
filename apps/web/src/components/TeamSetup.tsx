import { useState, type FormEvent } from 'react';
import { CUSTOM_DEFAULT_SETTINGS, type GameSettings } from 'game';

type Competition = GameSettings['competition'];

/** What the host chose for a session's teams, as `sessions.start` takes it. */
export type TeamsChosen = { competition: Competition; teamNames: string[] };

const CHOICES: { competition: Competition; label: string }[] = [
  { competition: 'COOPERATIVE', label: 'Together, as one team' },
  { competition: 'COMPETITIVE', label: 'Against each other, as two teams' },
];

/** Names to start from, one per team, so a casual game can start at once. */
const SUGGESTED: Record<Competition, string[]> = {
  COOPERATIVE: ['Everyone'],
  COMPETITIVE: ['Team 1', 'Team 2'],
};

/** What stops these names starting a session, as the server checks too. */
function problem(names: string[]) {
  const trimmed = names.map((name) => name.trim());
  if (trimmed.some((name) => name === '')) return 'Name every team.';
  const distinct = new Set(trimmed.map((name) => name.toLowerCase()));
  if (distinct.size !== trimmed.length) return 'Give each team its own name.';
  return null;
}

/**
 * Sets up a session's teams before it starts: playing together as one
 * team, or two teams competing, and their names. Tracked players come in
 * milestone 8.
 */
export function TeamSetup({
  onStart,
  onCancel,
  starting,
}: {
  onStart: (teams: TeamsChosen) => void;
  onCancel: () => void;
  starting: boolean;
}) {
  const [competition, setCompetition] = useState<Competition>(
    CUSTOM_DEFAULT_SETTINGS.competition,
  );
  const [names, setNames] = useState(SUGGESTED);
  const shown = names[competition];
  const wrong = problem(shown);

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
    if (wrong || starting) return;
    onStart({ competition, teamNames: shown.map((name) => name.trim()) });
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
                maxLength={40}
                className="rounded-md border border-neutral-300 bg-white px-2 py-1"
              />
            </div>
          );
        })}
      </div>
      {wrong && <p className="mt-2 text-sm text-red-700">{wrong}</p>}

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={wrong !== null || starting}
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
