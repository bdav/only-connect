import { z } from 'zod';
import { refuse } from './hostActions.js';
import { type RoundPlay } from './roundPlay.js';
import { shuffledWall, type WallContent, type WallTile } from './wall.js';

/** A wall's 16 tiles as its session laid them out: every one, once. */
const layoutSchema = z
  .array(
    z.object({
      group: z.number().int().min(0).max(3),
      clue: z.number().int().min(0).max(3),
    }),
  )
  .length(16)
  .refine(
    (tiles) =>
      new Set(tiles.map(({ group, clue }) => `${group}-${clue}`)).size === 16,
    { message: 'A wall has each of its 16 tiles once.' },
  );

type WallPlay = object;
type WallView = object;

/** Playing a Connecting Wall. */
export const wallPlay: RoundPlay<WallContent, WallPlay, WallView, WallTile[]> =
  {
    timerMs: 150_000,
    timerSpans: 'QUESTION',
    timerStarts: 'BY_PLAY',
    layout: { draw: shuffledWall, schema: layoutSchema },
    start: () => ({}),
    underWay: () => false,
    take: () => refuse("That can't be done in a Connecting Wall."),
    steps: () => [],
    view: () => ({}),
  };
