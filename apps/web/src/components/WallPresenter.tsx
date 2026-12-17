import { useState } from 'react';
import {
  wallGroupPlaces,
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
import { ModalDialog } from '@/components/ModalDialog';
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

/** Points with their sign. */
const signed = (points: number) => (points < 0 ? `−${-points}` : `+${points}`);

/**
 * A Connecting Wall for the host: who plays it, chosen before it's shown,
 * then its tiles to select as the team says, the groups found locked into
 * rows, labelled by the order found. Once every group is laid out, each row
 * holds its connection and explanation, and the playing team's connection
 * is judged there, in the rows' order, which reveals it to the room.
 */
export function WallToReveal({
  question,
  teams,
  can,
  take,
  outcome,
}: HostControls & {
  question: QuestionInPlay<'WALL'>;
  teams: readonly PlayTeam[];
  /** The state an action would lead to, or null if it can't be taken now */
  outcome: (action: StateAction) => SessionState | null;
}) {
  const { groups } = question.content;
  const { layout, play } = question;
  const rows = wallRows(play);
  const textAt = (place: number) =>
    wallTileText(question.content, layout, place);
  const left = wallTilesLeft(layout, play);
  const showSolution: HostAction = { type: 'SHOW_SOLUTION' };
  const [asking, setAsking] = useState(false);
  const [showing, setShowing] = useState(false);
  const playingTeam = teams.find((team) => team.id === play.teamId);
  // Named once every group is laid out, the playing team's alone
  const judging = rows.length === 4 && play.teamId !== null;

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
              onClick={(event) => {
                // Safari doesn't focus a clicked button, which the dialog
                // gives the focus back to
                event.currentTarget.focus();
                setAsking(true);
              }}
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
              {judging && (
                <ConnectionInRow
                  name={`Group ${order + 1}`}
                  group={groups[group]!}
                  revealed={order < play.connectionsRevealed}
                  judge={(correct) => ({
                    type: 'JUDGE_CONNECTION',
                    teamId: play.teamId!,
                    group,
                    correct,
                  })}
                  verdict={play.verdicts.find(
                    (verdict) => verdict.group === group,
                  )}
                  can={can}
                  take={take}
                  outcome={outcome}
                />
              )}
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

      {asking && (
        <ModalDialog
          title="Show the solution?"
          onClose={() => setAsking(false)}
          busy={showing}
        >
          <p className="mt-2 text-neutral-700">
            This ends play on the wall for {playingTeam?.name ?? 'the team'},
            and lays out the rest of its groups for nothing.
          </p>
          {/* Cancel first, so the dialog opens with the focus on it */}
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={showing}
              className="rounded-md px-4 py-2 text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setShowing(true);
                void take(showSolution).finally(() => {
                  setShowing(false);
                  setAsking(false);
                });
              }}
              disabled={showing || !can(showSolution)}
              className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50 disabled:hover:bg-neutral-900"
            >
              Show solution
            </button>
          </div>
        </ModalDialog>
      )}
    </>
  );
}

/**
 * A row's connection and explanation, which only the host sees until it's
 * out, and the playing team's judgement of it: Correct or Incorrect, either
 * of which reveals it, or what it was judged.
 */
function ConnectionInRow({
  name,
  group,
  revealed,
  judge,
  verdict,
  can,
  take,
  outcome,
}: HostControls & {
  name: string;
  group: { connection: string; explanation: string };
  revealed: boolean;
  judge: (correct: boolean) => StateAction;
  verdict: { correct: boolean; points: number } | undefined;
  outcome: (action: StateAction) => SessionState | null;
}) {
  // What the engine would score it, bonus included, so the rules live there
  const right = outcome(judge(true))?.decisions.at(-1)?.points;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Revealable revealed={revealed} label={`${name}'s connection`}>
        <span className="text-lg font-medium">{group.connection}</span>
      </Revealable>
      <p className="rounded-md bg-amber-50 p-2 text-sm">
        <span className="text-xs text-neutral-600">
          Explanation, only you see this:{' '}
        </span>
        {group.explanation.trim() || (
          <span className="text-neutral-500">None</span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2 self-center text-sm">
        {verdict ? (
          <p className="font-medium">
            {verdict.correct
              ? `Named right, ${signed(verdict.points)}`
              : 'Named wrong'}
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void take(judge(true))}
              disabled={!can(judge(true))}
              className="rounded-md bg-green-700 px-3 py-1.5 text-white hover:bg-green-800 disabled:opacity-40 disabled:hover:bg-green-700"
            >
              Correct {signed(right ?? 1)}
            </button>
            <button
              type="button"
              onClick={() => void take(judge(false))}
              disabled={!can(judge(false))}
              className="rounded-md bg-red-700 px-3 py-1.5 text-white hover:bg-red-800 disabled:opacity-40 disabled:hover:bg-red-700"
            >
              Incorrect
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** The main button's label for a step of a wall. */
export function WallStepLabel({
  step,
  play,
  teams,
}: {
  step: PlayAction | null;
  play: WallPlay;
  teams: readonly PlayTeam[];
}) {
  // It waits while the room plays: the tiles, then naming the connections
  if (step === null) {
    return wallRows(play).length === 4 ? (
      <>Connections to judge</>
    ) : (
      <>Tiles in play</>
    );
  }
  switch (step.type) {
    case 'CHOOSE_WALL_TEAM':
      return (
        <>{teams.find((team) => team.id === step.teamId)?.name} play the wall</>
      );
    case 'SHOW_WALL':
      return <>Show the wall</>;
    case 'SHOW_SOLUTION':
      return <>Show solution</>;
    // No other is one of its steps
    default:
      return null;
  }
}
