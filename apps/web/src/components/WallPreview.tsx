import { useEffect, useRef, useState } from 'react';
import {
  selectedGroup,
  shuffledWall,
  type WallContent,
  type WallTile,
} from 'game';

/** Found groups' colours, in the order found. Each is labelled too. */
const FOUND_COLOURS = [
  'bg-sky-100 border-sky-700',
  'bg-emerald-100 border-emerald-700',
  'bg-amber-100 border-amber-700',
  'bg-violet-100 border-violet-700',
];

const sameTile = (one: WallTile, other: WallTile) =>
  one.group === other.group && one.clue === other.clue;

const groupsNotIn = (found: number[]) =>
  [0, 1, 2, 3].filter((group) => !found.includes(group));

/** A wall just shuffled, with nothing found. */
const freshPlay = () => ({
  tiles: shuffledWall(Math.random),
  selected: [] as WallTile[],
  // The groups found, in that order
  found: [] as number[],
  message: 'Pick 4 clues that share a connection.',
});

/**
 * A Ready wall for its author to play: shuffled into a 4×4 grid, where
 * picking 4 clues locks a right group into a row with its connection, or
 * clears a wrong one. Finding three fills in the last. With no lives, timer
 * or points, and nothing saved.
 */
export function WallPreview({ content: { groups } }: { content: WallContent }) {
  const [play, setPlay] = useState(freshPlay);
  const { tiles, selected, found } = play;
  const remaining = tiles.filter(({ group }) => !found.includes(group));
  const isSelected = (tile: WallTile) =>
    selected.some((other) => sameTile(other, tile));

  const firstTile = useRef<HTMLButtonElement>(null);
  const reshuffleButton = useRef<HTMLButtonElement>(null);
  // The button just pressed goes once a group is found or the solution is
  // shown, so focus moves on: to the first clue left, or to Reshuffle
  useEffect(() => {
    if (found.length > 0)
      (firstTile.current ?? reshuffleButton.current)?.focus();
  }, [found]);

  function pick(tile: WallTile) {
    const picked = isSelected(tile)
      ? selected.filter((other) => !sameTile(other, tile))
      : [...selected, tile];
    if (picked.length < 4) {
      setPlay({ ...play, selected: picked });
      return;
    }
    const group = selectedGroup(picked);
    if (group === null) {
      setPlay({ ...play, selected: [], message: 'Not a group. Try again.' });
      return;
    }
    const nowFound = [...found, group];
    const last = groupsNotIn(nowFound);
    const connection = groups[group]!.connection.trim();
    setPlay({
      ...play,
      selected: [],
      ...(last.length === 1
        ? {
            found: [...nowFound, ...last],
            message: `That's a group: ${connection}. The last 4 clues make the last group.`,
          }
        : { found: nowFound, message: `That's a group: ${connection}.` }),
    });
  }

  function showSolution() {
    setPlay({
      ...play,
      selected: [],
      found: [...found, ...groupsNotIn(found)],
      message: 'The solution. Reshuffle to play again.',
    });
  }

  return (
    <>
      <p role="status" className="mt-1 text-sm text-neutral-600">
        {play.message}
      </p>
      <div className="mt-2 space-y-2 rounded-md bg-white p-2 sm:p-3">
        {found.map((group, order) => {
          const { connection, clues } = groups[group]!;
          return (
            <div
              key={group}
              role="group"
              aria-label={connection.trim()}
              className={`rounded-md border-2 p-2 ${FOUND_COLOURS[order]}`}
            >
              <p className="text-center text-sm font-semibold break-words">
                {connection}
              </p>
              <ul className="mt-2 grid grid-cols-4 gap-2">
                {clues.map((clue, index) => (
                  <li
                    key={index}
                    className="flex min-h-12 min-w-0 items-center justify-center rounded-md bg-white p-1 text-center text-xs font-medium sm:p-2 sm:text-sm"
                  >
                    <span className="min-w-0 break-words">{clue.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {remaining.length > 0 && (
          <div
            role="group"
            aria-label="Clues to group"
            className="grid grid-cols-4 gap-2"
          >
            {remaining.map((tile, index) => (
              <button
                key={`${tile.group}-${tile.clue}`}
                ref={index === 0 ? firstTile : undefined}
                type="button"
                aria-pressed={isSelected(tile)}
                onClick={() => pick(tile)}
                className={`flex min-h-16 min-w-0 items-center justify-center rounded-md border-2 p-1 text-xs font-medium sm:p-2 sm:text-sm ${
                  isSelected(tile)
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-300 bg-neutral-50 hover:border-neutral-500'
                }`}
              >
                <span className="min-w-0 break-words">
                  {groups[tile.group]!.clues[tile.clue]!.text}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        {remaining.length > 0 && (
          <button
            type="button"
            onClick={showSolution}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm hover:bg-neutral-50"
          >
            Show solution
          </button>
        )}
        <button
          ref={reshuffleButton}
          type="button"
          onClick={() => setPlay(freshPlay())}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm hover:bg-neutral-50"
        >
          Reshuffle
        </button>
      </div>
    </>
  );
}
