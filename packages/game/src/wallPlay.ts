import { z } from 'zod';
import { refuse } from './hostActions.js';
import { type PlayTeam, type RoundPlay, type Verdict } from './roundPlay.js';
import { type GameSettings } from './settings.js';
import {
  selectedGroup,
  shuffledWall,
  type WallContent,
  type WallTile,
} from './wall.js';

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

/** How far a Connecting Wall has got. */
type WallPlay = {
  /** The team playing it: fixed once it's shown */
  teamId: string | null;
  /** Whether its tiles are out */
  shown: boolean;
  /** The tiles selected, by their places in the layout, in that order */
  selected: number[];
  /** The groups found, in the order they were: the 4th resolved included */
  found: number[];
  /** How many wrong fours have been selected */
  failedAttempts: number;
  /** Lives left: null unless 3 lives are played, until 2 groups are found */
  lives: number | null;
  /** Why play on the tiles stopped before the wall was solved, if it has */
  frozen: 'TIME_UP' | 'NO_LIVES' | null;
  /** Whether the groups not found are laid out after those that were */
  solutionShown: boolean;
  /** How many groups' connections are out, in the order laid out */
  connectionsRevealed: number;
  /** The playing team's connections judged, each with its group */
  verdicts: (Verdict & { group: number })[];
};

/** How many lives a wall gives once 2 groups are found, if it gives any. */
const LIVES = 3;
/**
 * A wall's bonus: every group found by its playing team and every connection
 * named right, scored with the judgement that completes it, for 10 in all
 */
const BONUS = 2;

/**
 * What the audience may see of a wall. Never which group an unsolved tile is
 * in: a tile still to be grouped holds only its place on the wall, its text
 * and whether it's selected, in the order of the wall's places, never of the
 * groups.
 */
type WallView = {
  /** The playing team's name, once it's known */
  team: string | null;
  shown: boolean;
  /**
   * The groups laid out in rows, top down: those found, in that order, then
   * the rest once the solution's shown. Each with its clues and their places
   * on the wall, and its connection once revealed
   */
  groups: {
    found: boolean;
    clues: { tile: number; text: string }[];
    connection: string | null;
  }[];
  /** The tiles still to be grouped, by their places: none until it's shown */
  tiles: { tile: number; text: string; selected: boolean }[];
  failedAttempts: number;
  lives: number | null;
  frozen: WallPlay['frozen'];
};

/**
 * The team playing a wall: the one chosen, or the only one there is, or
 * null if it's still to be chosen.
 */
function playingTeam(play: WallPlay, teams: readonly PlayTeam[]) {
  if (play.teamId !== null) return play.teamId;
  return teams.length === 1 ? teams[0]!.id : null;
}

/** The text of the tile at a place in the layout. */
export function wallTileText(
  content: WallContent,
  layout: WallTile[],
  place: number,
) {
  const { group, clue } = layout[place]!;
  return content.groups[group]!.clues[clue]!.text;
}

/**
 * Whether naming this last connection right earns the wall's bonus: every
 * group found by the playing team, none laid out by Show solution, and every
 * connection named right, as on the show.
 */
function earnsBonus(play: WallPlay, verdicts: { correct: boolean }[]) {
  return (
    !play.solutionShown &&
    play.found.length === 4 &&
    verdicts.length === 4 &&
    verdicts.every((verdict) => verdict.correct)
  );
}

/** Whether the tiles can still be played. */
function inPlay(play: WallPlay) {
  return (
    play.shown &&
    play.found.length < 4 &&
    play.frozen === null &&
    !play.solutionShown
  );
}

/** A wall's groups, by their order in its content. */
const GROUPS = [0, 1, 2, 3];

/** The groups not found yet, in their order in the wall's content. */
const groupsLeft = (found: number[]) =>
  GROUPS.filter((group) => !found.includes(group));

/**
 * The groups laid out in rows, top down: those found, in that order, then,
 * once the solution's shown, the rest.
 */
export function wallRows(play: Pick<WallPlay, 'found' | 'solutionShown'>) {
  const { found, solutionShown } = play;
  return solutionShown ? [...found, ...groupsLeft(found)] : found;
}

/**
 * Every group in the order the host lists them: those laid out, in their
 * rows, then the rest.
 */
export function wallGroupsInOrder(
  play: Pick<WallPlay, 'found' | 'solutionShown'>,
) {
  const rows = wallRows(play);
  return [...rows, ...groupsLeft(rows)];
}

/** The places of a group's tiles in the layout, in its clues' order. */
export function wallGroupPlaces(layout: WallTile[], group: number) {
  return [...layout.keys()]
    .filter((place) => layout[place]!.group === group)
    .sort((one, other) => layout[one]!.clue - layout[other]!.clue);
}

/** The places of the tiles still to be grouped, in the layout's order. */
export function wallTilesLeft(
  layout: WallTile[],
  play: Pick<WallPlay, 'found' | 'solutionShown'>,
) {
  const rows = wallRows(play);
  return [...layout.keys()].filter(
    (place) => !rows.includes(layout[place]!.group),
  );
}

/**
 * The group whose connection is being asked: the next in the rows to be
 * revealed, once every group is laid out, or null before then and after the
 * last is out.
 */
export function wallGroupAsked(
  play: Pick<WallPlay, 'found' | 'solutionShown' | 'connectionsRevealed'>,
): number | null {
  const rows = wallRows(play);
  if (rows.length < 4) return null;
  return rows[play.connectionsRevealed] ?? null;
}

/** Points for the playing team, as scoring allows, or none. */
function scoring(
  teamId: string | null,
  points: number,
  settings: GameSettings,
) {
  if (!settings.scoring || teamId === null) return {};
  return { scored: { teamId, points } };
}

/**
 * A 4th tile selected: a right four is the next group found, scoring 1, and
 * the 4th resolves itself after 3, with 2 more for the whole wall; a wrong
 * four clears, counting a failed attempt and, with lives in play, a life.
 */
function checkFour(
  play: WallPlay,
  four: number[],
  layout: WallTile[],
  settings: GameSettings,
) {
  const group = selectedGroup(four.map((place) => layout[place]!));
  if (group === null) {
    const lives = play.lives === null ? null : play.lives - 1;
    return {
      play: {
        ...play,
        selected: [],
        failedAttempts: play.failedAttempts + 1,
        lives,
        frozen: lives === 0 ? ('NO_LIVES' as const) : null,
      },
      stopsTimer: lives === 0,
    };
  }
  const found = [...play.found, group];
  const left = groupsLeft(found);
  const solved = left.length === 1;
  const livesStart =
    settings.wallMistakes === 'THREE_LIVES' && found.length === 2;
  return {
    play: {
      ...play,
      selected: [],
      found: solved ? [...found, ...left] : found,
      lives: livesStart ? LIVES : play.lives,
    },
    // The group just found, and the 4th with it once the wall's solved
    ...scoring(play.teamId, solved ? 2 : 1, settings),
    stopsTimer: solved,
  };
}

/**
 * Playing a Connecting Wall (plan.md §7.2): the host selects its tiles as
 * the playing team says, the 4th checked against the groups, then judges
 * each group's connection.
 */
export const wallPlay: RoundPlay<WallContent, WallPlay, WallView, WallTile[]> =
  {
    // The show's 2:30
    timerMs: 150_000,
    timerSpans: 'QUESTION',
    // Showing the wall starts it (`SHOW_WALL`), so there's no Start
    timerStarts: 'BY_PLAY',

    // Shuffled once as the session starts, so every screen and replay agrees
    layout: { draw: shuffledWall, schema: layoutSchema },

    start: () => ({
      teamId: null,
      shown: false,
      selected: [],
      found: [],
      failedAttempts: 0,
      lives: null,
      frozen: null,
      solutionShown: false,
      connectionsRevealed: 0,
      verdicts: [],
    }),

    underWay: (play) => play.shown,

    take({ play, layout }, action, settings, teams) {
      switch (action.type) {
        case 'CHOOSE_WALL_TEAM':
          if (play.shown) refuse('The wall is already being played.');
          if (play.teamId === action.teamId) {
            refuse('That team is already playing the wall.');
          }
          return { play: { ...play, teamId: action.teamId } };
        case 'SHOW_WALL': {
          if (play.shown) refuse('The wall is already shown.');
          const teamId = playingTeam(play, teams);
          if (teamId === null) refuse('Choose the team that plays the wall.');
          return { play: { ...play, teamId, shown: true }, startsTimer: true };
        }
        case 'SELECT_TILE': {
          if (!inPlay(play)) refuse('No tiles are in play.');
          const { tile } = action;
          if (play.found.includes(layout[tile]!.group)) {
            refuse('That tile is in a group already.');
          }
          if (play.selected.includes(tile)) refuse('That tile is selected.');
          // The clock runs while tiles are played, as after a pause or on
          // coming back to the wall, where nothing else would start it
          const selected = [...play.selected, tile];
          if (selected.length < 4) {
            return { play: { ...play, selected }, startsTimer: true };
          }
          return {
            startsTimer: true,
            ...checkFour(play, selected, layout, settings),
          };
        }
        case 'DESELECT_TILE':
          if (!inPlay(play)) refuse('No tiles are in play.');
          if (!play.selected.includes(action.tile)) {
            refuse("That tile isn't selected.");
          }
          return {
            play: {
              ...play,
              selected: play.selected.filter((tile) => tile !== action.tile),
            },
          };
        // Gives up on the tiles, for nothing: the time's up, the lives are
        // gone, or the host calls it
        case 'SHOW_SOLUTION':
          if (!play.shown) refuse("The wall isn't shown yet.");
          if (play.solutionShown) refuse('The solution is already shown.');
          if (play.found.length === 4) refuse('The wall is solved.');
          return {
            play: { ...play, selected: [], solutionShown: true },
            stopsTimer: true,
          };
        // The playing team names each group's connection in turn, untimed
        // Judging a connection reveals it, if it isn't out already, as one
        // judged and then undone is
        case 'JUDGE_CONNECTION': {
          const { teamId, group, correct } = action;
          if (wallRows(play).length < 4) {
            refuse('The groups are still being found.');
          }
          if (teamId !== play.teamId) {
            refuse('Only the team playing the wall names its connections.');
          }
          if (play.verdicts.some((verdict) => verdict.group === group)) {
            refuse("That team has already named this group's connection.");
          }
          const revealed = wallRows(play)
            .slice(0, play.connectionsRevealed)
            .includes(group);
          if (!revealed && group !== wallGroupAsked(play)) {
            refuse('The connections are named in the order of the rows.');
          }
          const named = [...play.verdicts, { correct }];
          const bonus = earnsBonus(play, named) ? BONUS : 0;
          const judged = {
            teamId,
            correct,
            points: correct && settings.scoring ? 1 + bonus : 0,
          };
          return {
            play: {
              ...play,
              connectionsRevealed:
                play.connectionsRevealed + (revealed ? 0 : 1),
              verdicts: [...play.verdicts, { ...judged, group }],
            },
            judged,
          };
        }
        default:
          return refuse("That can't be done in a Connecting Wall.");
      }
    },

    // In competitive play, the first team is offered first, as it starts
    steps: (teams) => [
      { type: 'SHOW_WALL' },
      ...teams.map(({ id }) => ({
        type: 'CHOOSE_WALL_TEAM' as const,
        teamId: id,
      })),
      { type: 'SHOW_SOLUTION' },
    ],

    // The main button offers nothing that would end play on the tiles, or
    // pass connections by unnamed: the host shows the solution early from
    // the wall itself, and judges each connection in its row
    waits: (play) =>
      inPlay(play) || (wallRows(play).length === 4 && play.verdicts.length < 4),

    // Undo voids a judgement's points, never the connection it revealed
    voided: ({ play }, action) => {
      if (action.type !== 'JUDGE_CONNECTION') return play;
      const out = wallRows(play).slice(0, play.connectionsRevealed);
      if (out.includes(action.group)) return play;
      return { ...play, connectionsRevealed: play.connectionsRevealed + 1 };
    },

    // Play on the tiles stops, keeping what's selected
    timeUp: (play) =>
      inPlay(play) ? { ...play, frozen: 'TIME_UP' as const } : play,

    view: ({ content, play, layout }, teams) => {
      const teamId = playingTeam(play, teams);
      const rows = wallRows(play);
      const textAt = (place: number) => wallTileText(content, layout, place);
      return {
        team: teams.find((team) => team.id === teamId)?.name ?? null,
        shown: play.shown,
        groups: rows.map((group, row) => ({
          found: play.found.includes(group),
          clues: wallGroupPlaces(layout, group).map((tile) => ({
            tile,
            text: textAt(tile),
          })),
          connection:
            row < play.connectionsRevealed
              ? content.groups[group]!.connection
              : null,
        })),
        tiles: play.shown
          ? wallTilesLeft(layout, play).map((tile) => ({
              tile,
              text: textAt(tile),
              selected: play.selected.includes(tile),
            }))
          : [],
        failedAttempts: play.failedAttempts,
        lives: play.lives,
        frozen: play.frozen,
      };
    },
  };
