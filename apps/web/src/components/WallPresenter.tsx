import {
  wallGroupAsked,
  wallGroupPlaces,
  wallGroupsInOrder,
  wallRows,
  wallTileText,
  wallTilesLeft,
  type HostAction,
  type PlayTeam,
  type PlayAction,
  type PlayState,
  type QuestionInPlay,
  type SessionState,
  type StateAction,
} from 'game';
import { AnswerJudging } from '@/components/HostQuestion';
import { Revealable } from '@/components/Revealable';
import { SlidingTiles } from '@/components/SlidingTiles';
import { type HostControls } from '@/lib/hostControls';
import { FOUND_COLOURS, UNFOUND_COLOUR } from '@/lib/wallColours';

type WallPlay = PlayState<'WALL'>;

/** Where play on the wall's tiles is, as the host is told. */
function wallStatus(play: WallPlay) {
  if (!play.shown) return 'Not shown yet.';
  if (play.found.length === 4) return 'Solved.';
  if (play.solutionShown) return 'Solution shown.';
  if (play.frozen === 'TIME_UP') return "Time's up: the wall is frozen.";
  if (play.frozen === 'NO_LIVES') return 'Out of lives: the wall is frozen.';
  return 'Select the tiles the team names.';
}

/** The failed attempts, and the lives left once they count. */
function mistakes({ failedAttempts, lives }: WallPlay) {
  const attempts = `${failedAttempts} failed attempt${failedAttempts === 1 ? '' : 's'}`;
  if (lives === null) return attempts;
  return `${attempts} · ${lives} ${lives === 1 ? 'life' : 'lives'} left`;
}

/**
 * A Connecting Wall for the host: who plays it, chosen before it's shown,
 * then its tiles to select as the team says, the groups found locked into
 * rows, labelled by the order found, and every group's connection and
 * explanation, which the host reveals to the room in turn once the wall is
 * done.
 */
export function WallToReveal({
  question,
  teams,
  can,
  take,
}: HostControls & {
  question: QuestionInPlay<'WALL'>;
  teams: readonly PlayTeam[];
}) {
  const { groups } = question.content;
  const { layout, play } = question;
  const rows = wallRows(play);
  const textAt = (place: number) =>
    wallTileText(question.content, layout, place);
  const left = wallTilesLeft(layout, play);
  const showSolution: HostAction = { type: 'SHOW_SOLUTION' };

  return (
    <>
      {!play.shown && teams.length > 1 && (
        <div
          role="group"
          aria-label="Who plays the wall"
          className="mt-6 flex flex-wrap items-center gap-2"
        >
          <span className="text-sm text-neutral-600">Who plays the wall?</span>
          {teams.map((team) => {
            const choose: HostAction = {
              type: 'CHOOSE_WALL_TEAM',
              teamId: team.id,
            };
            const chosen = play.teamId === team.id;
            return (
              <button
                key={team.id}
                type="button"
                aria-pressed={chosen}
                onClick={() => void take(choose)}
                disabled={chosen || !can(choose)}
                className={`rounded-md px-3 py-1.5 ring-1 ring-neutral-300 disabled:cursor-default ${
                  chosen
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-700 hover:bg-neutral-100 disabled:opacity-40'
                }`}
              >
                {team.name}
              </button>
            );
          })}
        </div>
      )}

      <section aria-labelledby="wall" className="mt-6">
        <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
          <h2 id="wall" className="font-semibold">
            Wall
          </h2>
          <p role="status" className="text-neutral-700">
            {wallStatus(play)}
          </p>
          <p className="text-neutral-600">{mistakes(play)}</p>
          {/* Apart from the main button, which waits while tiles are played,
              so the wall is never given up by habit */}
          {play.shown && left.length > 0 && !play.frozen && (
            <button
              type="button"
              onClick={() => void take(showSolution)}
              disabled={!can(showSolution)}
              className="ml-auto rounded-md px-2 py-1 text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
            >
              Show solution now
            </button>
          )}
        </div>
        <SlidingTiles
          arrangement={rows.join()}
          className="mt-2 space-y-2 rounded-md bg-white"
        >
          {rows.map((group, order) => (
            <div
              key={group}
              role="group"
              aria-label={`Group ${order + 1}`}
              className={`rounded-md border-2 p-2 ${
                play.found.includes(group)
                  ? FOUND_COLOURS[order]
                  : UNFOUND_COLOUR
              }`}
            >
              <p className="text-sm font-semibold">
                Group {order + 1}
                {!play.found.includes(group) && ' · not found'}
              </p>
              <ul className="mt-1 grid grid-cols-4 gap-2">
                {wallGroupPlaces(layout, group).map((place) => (
                  <li
                    key={place}
                    data-tile={place}
                    className="z-10 flex min-h-12 min-w-0 items-center justify-center rounded-md bg-white p-1 text-center text-sm font-medium"
                  >
                    <span className="min-w-0 break-words">{textAt(place)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {left.length > 0 && (
            <div
              role="group"
              aria-label="Tiles to group"
              className="grid grid-cols-4 gap-2"
            >
              {left.map((place) => {
                const selected = play.selected.includes(place);
                const toggle: HostAction = {
                  type: selected ? 'DESELECT_TILE' : 'SELECT_TILE',
                  tile: place,
                };
                return (
                  <button
                    key={place}
                    data-tile={place}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => void take(toggle)}
                    disabled={!can(toggle)}
                    className={`flex min-h-16 ${play.shown ? '' : 'opacity-60'} min-w-0 items-center justify-center rounded-md border-2 p-1 text-sm font-medium disabled:cursor-default sm:p-2 ${
                      selected
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-300 bg-neutral-50 enabled:hover:border-neutral-500'
                    }`}
                  >
                    <span className="min-w-0 break-words">{textAt(place)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </SlidingTiles>
      </section>

      <ol aria-label="Connections" className="mt-4 grid gap-3 sm:grid-cols-2">
        {wallGroupsInOrder(play).map((group, order) => {
          const { connection, explanation, clues } = groups[group]!;
          const laidOut = order < rows.length;
          const name = laidOut ? `Group ${order + 1}` : 'Not found yet';
          const toggle: HostAction | null = !laidOut
            ? null
            : order === play.connectionsRevealed
              ? { type: 'REVEAL_CONNECTION' }
              : order === play.connectionsRevealed - 1
                ? { type: 'HIDE_CONNECTION' }
                : null;
          return (
            // Two rows, so the card fills what's left above the explanation
            <li key={group} className="grid grid-rows-[1fr_auto]">
              <Revealable
                revealed={order < play.connectionsRevealed}
                label={`${name}'s connection: ${connection}`}
                onToggle={
                  toggle && can(toggle) ? () => void take(toggle) : undefined
                }
              >
                <span className="text-xs text-neutral-500">{name}</span>
                <span className="text-sm">
                  {clues.map((clue) => clue.text).join(' · ')}
                </span>
                <span className="text-lg font-medium">{connection}</span>
              </Revealable>
              <p className="mt-1 rounded-md bg-amber-50 p-2 text-sm">
                <span className="text-xs text-neutral-600">
                  Explanation, only you see this:{' '}
                </span>
                {explanation.trim() || (
                  <span className="text-neutral-500">None</span>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/**
 * Judging the playing team's connection for the group being asked, in the
 * order the rows are laid out: nothing for any other team.
 */
export function WallJudging({
  question,
  teamId,
  ...judging
}: HostControls & {
  question: QuestionInPlay<'WALL'>;
  teamId: string;
  outcome: (action: StateAction) => SessionState | null;
}) {
  const { play } = question;
  if (teamId !== play.teamId) return null;
  const asked = wallGroupAsked(play);
  return (
    <>
      <p className="w-full text-neutral-600">
        {asked !== null
          ? `Group ${play.connectionsRevealed + 1}'s connection`
          : wallRows(play).length < 4
            ? 'Connections are named once the wall is done'
            : 'Every connection is out'}
      </p>
      <AnswerJudging
        verdicts={play.verdicts.filter((verdict) => verdict.group === asked)}
        answering="connection"
        teamId={teamId}
        {...judging}
      />
    </>
  );
}

/** The main button's label for a step of a wall. */
export function WallStepLabel({
  step,
  play,
  teams,
}: {
  step: PlayAction;
  play: WallPlay;
  teams: readonly PlayTeam[];
}) {
  switch (step.type) {
    case 'CHOOSE_WALL_TEAM':
      return (
        <>{teams.find((team) => team.id === step.teamId)?.name} play the wall</>
      );
    case 'SHOW_WALL':
      return <>Show the wall</>;
    case 'SHOW_SOLUTION':
      return <>Show solution</>;
    case 'REVEAL_CONNECTION':
      return <>Reveal group {play.connectionsRevealed + 1}&apos;s connection</>;
    // No other is one of its steps
    default:
      return null;
  }
}
