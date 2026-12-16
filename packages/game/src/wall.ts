import { z } from 'zod';
import { filledIn, textClue } from './fields.js';

/** A Group: its clues, what connects them, and a note on it for the host. */
const group = z.object({
  clues: z.array(textClue).max(4),
  connection: z.string().max(500),
  explanation: z.string().max(2000),
});

/**
 * Any Connecting Wall as it's being written, which every save passes, so
 * autosave never fails because a wall is incomplete. Each group has its own
 * explanation; the wall as a whole has none.
 */
export const wallDraftSchema = z.object({
  groups: z.array(group).max(4),
});

export type WallContent = z.infer<typeof wallDraftSchema>;

/** A wall that hasn't been written yet: 4 groups of 4 empty clues. */
export function emptyWallContent(): WallContent {
  return {
    groups: Array.from({ length: 4 }, () => ({
      clues: Array.from({ length: 4 }, () => ({ kind: 'text', text: '' })),
      connection: '',
      explanation: '',
    })),
  };
}

/** One of a wall's clues, by its group and its place there, both from 0. */
export type WallTile = { group: number; clue: number };

/**
 * A clue's text as players tell clues apart: capitals, the spaces around it,
 * how many spaces or which kind are inside it, characters with no width, as
 * pasted text can hold, and how its accents are encoded make no difference.
 */
const asSeen = (text: string) =>
  text
    // Zero-width space, word joiner and soft hyphen. Not the zero-width
    // joiners, which change how emoji and some scripts look
    .replace(/[\u200B\u2060\u00AD]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    // Last, as lower-casing can leave an accent apart from its letter
    .normalize('NFC');

/**
 * The first other clue on the wall that reads the same as this one, or null
 * when it's the only one or blank. Nobody could tell the two apart, so
 * neither could be put in the right group.
 */
export function matchingClue(
  { groups }: WallContent,
  tile: WallTile,
): WallTile | null {
  const textOf = (group: number, clue: number) =>
    asSeen(groups[group]?.clues[clue]?.text ?? '');
  const text = textOf(tile.group, tile.clue);
  if (!text) return null;
  for (const [group, { clues }] of groups.entries()) {
    for (const clue of clues.keys()) {
      if (group === tile.group && clue === tile.clue) continue;
      if (textOf(group, clue) === text) return { group, clue };
    }
  }
  return null;
}

/**
 * A Connecting Wall ready to play: 4 groups, each with 4 clues and a
 * connection, none of them blank, and no two clues the same. Explanations
 * are optional. Clues that fit another group in meaning are allowed: red
 * herrings are the point, and making the wall solvable is its author's job.
 */
export const wallPlayableSchema = wallDraftSchema
  .extend({
    groups: z
      .array(
        group.extend({
          clues: z.array(textClue.extend({ text: filledIn })).length(4),
          connection: filledIn,
        }),
      )
      .length(4),
  })
  .refine(
    (content) =>
      content.groups.every(({ clues }, group) =>
        clues.every((_, clue) => !matchingClue(content, { group, clue })),
      ),
    { message: 'Two clues are the same.' },
  );

/**
 * A wall's 16 tiles shuffled for its 4×4 grid, row by row. `random` returns
 * a number in [0, 1), as `Math.random` does; it's passed in so the engine
 * stays free of randomness of its own, and a session draws its shuffle once,
 * as its Snapshot is taken (ADR-0002).
 */
export function shuffledWall(random: () => number): WallTile[] {
  const tiles = Array.from({ length: 16 }, (_, at) => ({
    group: Math.floor(at / 4),
    clue: at % 4,
  }));
  // Fisher–Yates, so every order is as likely as any other
  for (let last = tiles.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [tiles[last], tiles[other]] = [tiles[other]!, tiles[last]!];
  }
  return tiles;
}

/**
 * Which group a selection of tiles is: the one all 4 belong to, or null
 * when they aren't 4 different tiles of one group.
 */
export function selectedGroup(tiles: WallTile[]): number | null {
  const group = tiles[0]?.group;
  if (group === undefined) return null;
  const clues = new Set(tiles.map(({ clue }) => clue));
  const isGroup =
    tiles.length === 4 &&
    clues.size === 4 &&
    tiles.every((tile) => tile.group === group);
  return isGroup ? group : null;
}
