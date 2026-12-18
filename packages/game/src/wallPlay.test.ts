import { describe, expect, it } from 'vitest';
import { type HostAction, type LoggedAction } from './hostActions.js';
import { type PlayState } from './roundPlay.js';
import {
  canTake,
  currentPlay,
  nextAction,
  reduce,
  type SessionState,
} from './session.js';
import { CUSTOM_DEFAULT_SETTINGS, type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';
import { timeLeft } from './timer.js';
import { type WallTile } from './wall.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });
const group = (connection: string, ...clues: string[]) => ({
  clues: clues.map(text),
  connection,
  explanation: `About ${connection}`,
});

/**
 * Laid out column by column: group g's tiles are at places g, g + 4, g + 8
 * and g + 12, so each row holds one of every group.
 */
const layout: WallTile[] = Array.from({ length: 16 }, (_, place) => ({
  group: place % 4,
  clue: Math.floor(place / 4),
}));
const placesOf = (group: number) => [group, group + 4, group + 8, group + 12];

const wall: SnapshotQuestion = {
  id: 'w1',
  codename: 'Codename w1',
  roundType: 'WALL',
  content: {
    groups: [
      group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
      group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
      group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
      group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
    ],
  },
  layout,
};

const snapshot: Snapshot = {
  rounds: [{ type: 'WALL', questions: [wall, { ...wall, id: 'w2' }] }],
};

const owls = { id: 't-owls', name: 'Owls' };
const larks = { id: 't-larks', name: 'Larks' };
const competitive: GameSettings = {
  ...CUSTOM_DEFAULT_SETTINGS,
  competition: 'COMPETITIVE',
};
const threeLives: GameSettings = {
  ...competitive,
  wallMistakes: 'THREE_LIVES',
};

/** Plays actions at the times given, in seconds after the first. */
const began = Date.parse('2026-12-17T20:00:00Z');
const timed =
  (settings: GameSettings, teams = [owls, larks]) =>
  (...actions: [number, LoggedAction['action']][]) =>
    reduce(
      snapshot,
      settings,
      teams,
      actions.map(([seconds, action], index) => ({
        action,
        at: began + seconds * 1000,
        sequence: index + 1,
      })),
    );
/** Plays actions, all at the start, as when their times don't matter. */
const untimed =
  (settings: GameSettings, teams = [owls, larks]) =>
  (...actions: LoggedAction['action'][]) =>
    timed(
      settings,
      teams,
    )(...actions.map((action): [number, typeof action] => [0, action]));

const play = untimed(competitive);
const playAt = timed(competitive);

const owlsPlay: HostAction = { type: 'CHOOSE_WALL_TEAM', teamId: owls.id };
const larksPlay: HostAction = { type: 'CHOOSE_WALL_TEAM', teamId: larks.id };
const showWall: HostAction = { type: 'SHOW_WALL' };
const showSolution: HostAction = { type: 'SHOW_SOLUTION' };
const select = (tile: number): HostAction => ({ type: 'SELECT_TILE', tile });
const deselect = (tile: number): HostAction => ({
  type: 'DESELECT_TILE',
  tile,
});
/** Selecting a group's 4 tiles, in order. */
const selectGroup = (group: number) => placesOf(group).map(select);
/** Selecting 4 tiles that aren't a group: the first row's, one of each. */
const wrongFour = [0, 1, 2, 3].map(select);
/** A wrong four from groups 2 and 3, once groups 0 and 1 are found. */
const wrongOfTheRest = [2, 3, 6, 7].map(select);
/** Judging a team's connection for a group, which reveals it too. */
const judge = (
  team: { id: string },
  group: number,
  correct: boolean,
): HostAction => ({
  type: 'JUDGE_CONNECTION',
  teamId: team.id,
  group,
  correct,
});

const wallPlay = (state: SessionState) =>
  currentPlay(state) as PlayState<'WALL'>;
const scores = (state: SessionState) =>
  state.teams.map((team) => [team.name, team.score]);
const can = (state: SessionState, action: HostAction, settings = competitive) =>
  canTake(snapshot, settings, state, action, began);
/** What the timer shows, in seconds, that many after the first action. */
const leftAt = (state: SessionState, seconds: number) =>
  timeLeft(state.timer, began + seconds * 1000) / 1000;

describe('who plays a wall', () => {
  it('is chosen first in competitive play, which the main button offers', () => {
    const state = play();
    expect(can(state, showWall)).toBe(false);
    expect(nextAction(snapshot, competitive, state)).toEqual(owlsPlay);

    const chosen = play(larksPlay);
    expect(wallPlay(chosen).teamId).toBe(larks.id);
    expect(nextAction(snapshot, competitive, chosen)).toEqual(showWall);
  });

  it('can change until the wall is shown, then is fixed', () => {
    expect(wallPlay(play(owlsPlay, larksPlay)).teamId).toBe(larks.id);
    expect(can(play(owlsPlay, showWall), larksPlay)).toBe(false);
  });

  it('is the one team in cooperative play, with no choosing', () => {
    const cooperative = untimed(CUSTOM_DEFAULT_SETTINGS, [owls]);
    expect(
      nextAction(snapshot, CUSTOM_DEFAULT_SETTINGS, cooperative()),
    ).toEqual(showWall);
    expect(wallPlay(cooperative(showWall)).teamId).toBe(owls.id);
  });
});

describe('showing a wall', () => {
  it('opens hidden, with its timer waiting at 2:30 and no Start', () => {
    const state = play(owlsPlay);
    expect(wallPlay(state).shown).toBe(false);
    expect(state.timer).toEqual({
      durationMs: 150_000,
      remainingMs: 150_000,
      startedAt: null,
    });
    expect(can(state, { type: 'START_TIMER' })).toBe(false);
  });

  it('starts its timer as it shows, and Start then only resumes it', () => {
    const state = playAt(
      [0, owlsPlay],
      [5, showWall],
      [65, { type: 'PAUSE_TIMER' }],
    );
    expect(wallPlay(state).shown).toBe(true);
    expect(state.timerShown).toBe(true);
    expect(leftAt(state, 100)).toBe(90);
    expect(can(state, { type: 'START_TIMER' })).toBe(true);
  });

  it('is shown once', () => {
    expect(can(play(owlsPlay, showWall), showWall)).toBe(false);
  });
});

describe('selecting tiles', () => {
  const shown = [owlsPlay, showWall];

  it('selects and deselects them, in the order selected', () => {
    expect(wallPlay(play(...shown, select(5), select(2))).selected).toEqual([
      5, 2,
    ]);
    expect(
      wallPlay(play(...shown, select(5), select(2), deselect(5))).selected,
    ).toEqual([2]);
  });

  it('is refused before the wall is shown, and for a tile already in a group', () => {
    expect(can(play(owlsPlay), select(0))).toBe(false);
    const found = play(...shown, ...selectGroup(0));
    expect(can(found, select(placesOf(0)[1]!))).toBe(false);
    expect(can(play(...shown), deselect(0))).toBe(false);
    expect(can(play(...shown, select(0)), select(0))).toBe(false);
  });

  it('clears a wrong four, counting a failed attempt', () => {
    const state = play(...shown, ...wrongFour);
    expect(wallPlay(state).selected).toEqual([]);
    expect(wallPlay(state).found).toEqual([]);
    expect(wallPlay(state).failedAttempts).toBe(1);
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
  });

  it('locks a right four as the next group found, scoring the playing team 1', () => {
    const state = play(...shown, ...selectGroup(2), ...selectGroup(0));
    expect(wallPlay(state).found).toEqual([2, 0]);
    expect(wallPlay(state).selected).toEqual([]);
    expect(scores(state)).toEqual([
      ['Owls', 2],
      ['Larks', 0],
    ]);
  });

  it('scores nothing for groups with scoring off', () => {
    const unscored = untimed({ ...competitive, scoring: false });
    const state = unscored(owlsPlay, showWall, ...selectGroup(2));
    expect(wallPlay(state).found).toEqual([2]);
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
  });
});

describe('finding three groups', () => {
  const solved = playAt(
    [0, larksPlay],
    [0, showWall],
    ...[...selectGroup(3), ...selectGroup(1), ...selectGroup(0)].map(
      (action) => [30, action] as [number, HostAction],
    ),
  );

  it('resolves the fourth', () => {
    expect(wallPlay(solved).found).toEqual([3, 1, 0, 2]);
  });

  it('scores 1 for each of the four, the fourth included, and no bonus for the groups alone', () => {
    expect(scores(solved)).toEqual([
      ['Owls', 0],
      ['Larks', 4],
    ]);
  });

  it('stops the timer as the wall is solved', () => {
    expect(solved.timer.startedAt).toBeNull();
    expect(leftAt(solved, 100)).toBe(120);
  });

  it('leaves no tile to select', () => {
    expect(can(solved, select(0))).toBe(false);
  });
});

describe('unlimited mistakes', () => {
  it('never run out, however many', () => {
    const mistakes = Array.from({ length: 10 }, () => wrongOfTheRest).flat();
    const state = play(
      owlsPlay,
      showWall,
      ...selectGroup(0),
      ...selectGroup(1),
      ...mistakes,
    );
    expect(wallPlay(state).failedAttempts).toBe(10);
    expect(wallPlay(state).lives).toBeNull();
    expect(can(state, select(2))).toBe(true);
  });
});

describe('three lives', () => {
  const withLives = untimed(threeLives);
  const wrong = wrongOfTheRest;

  it('cost nothing before two groups are found', () => {
    const state = withLives(
      owlsPlay,
      showWall,
      ...wrongFour,
      ...wrongFour,
      ...wrongFour,
      ...wrongFour,
    );
    expect(wallPlay(state).failedAttempts).toBe(4);
    expect(wallPlay(state).lives).toBeNull();
    expect(can(state, select(0), threeLives)).toBe(true);
  });

  it('are 3 once two groups are found, each mistake costing one', () => {
    const two = [owlsPlay, showWall, ...selectGroup(0), ...selectGroup(1)];
    expect(wallPlay(withLives(...two)).lives).toBe(3);
    expect(wallPlay(withLives(...two, ...wrong)).lives).toBe(2);
  });

  it('freeze the wall once they run out, stopping its timer', () => {
    const state = timed(threeLives)(
      [0, owlsPlay],
      [0, showWall],
      ...[
        ...selectGroup(0),
        ...selectGroup(1),
        ...wrong,
        ...wrong,
        ...wrong,
      ].map((action) => [40, action] as [number, HostAction]),
    );
    expect(wallPlay(state).lives).toBe(0);
    expect(wallPlay(state).frozen).toBe('NO_LIVES');
    expect(can(state, select(2), threeLives)).toBe(false);
    expect(state.timer.startedAt).toBeNull();
    expect(leftAt(state, 100)).toBe(110);
    expect(scores(state)).toEqual([
      ['Owls', 2],
      ['Larks', 0],
    ]);
  });
});

describe("time's up on a wall", () => {
  const timeUp: HostAction = { type: 'TIME_UP' };
  const frozen = playAt(
    [0, owlsPlay],
    [0, showWall],
    ...selectGroup(1).map((action) => [20, action] as [number, HostAction]),
    [150, select(0)],
    [150, timeUp],
  );

  it('freezes the wall, keeping its selection, so no tile can be selected', () => {
    expect(wallPlay(frozen).frozen).toBe('TIME_UP');
    expect(wallPlay(frozen).selected).toEqual([0]);
    expect(can(frozen, select(2))).toBe(false);
    expect(can(frozen, deselect(0))).toBe(false);
  });

  it('leaves a solved wall as it was', () => {
    const solved = playAt(
      [0, owlsPlay],
      [0, showWall],
      ...[...selectGroup(0), ...selectGroup(1), ...selectGroup(2)].map(
        (action) => [10, action] as [number, HostAction],
      ),
      [11, { type: 'START_TIMER' }],
      [200, timeUp],
    );
    expect(wallPlay(solved).frozen).toBeNull();
  });
});

describe('showing the solution', () => {
  it('lays out the groups not found after those that were, scoring nothing', () => {
    const state = play(
      owlsPlay,
      showWall,
      ...selectGroup(2),
      select(0),
      showSolution,
    );
    expect(wallPlay(state).found).toEqual([2]);
    expect(wallPlay(state).solutionShown).toBe(true);
    expect(wallPlay(state).selected).toEqual([]);
    expect(can(state, select(1))).toBe(false);
    expect(scores(state)).toEqual([
      ['Owls', 1],
      ['Larks', 0],
    ]);
  });

  it('is the main step once the tiles are frozen, and stops the timer', () => {
    const state = playAt([0, owlsPlay], [0, showWall], [30, showSolution]);
    expect(state.timer.startedAt).toBeNull();
    expect(leftAt(state, 100)).toBe(120);
    const frozen = playAt(
      [0, owlsPlay],
      [0, showWall],
      [150, { type: 'TIME_UP' }],
    );
    expect(nextAction(snapshot, competitive, frozen)).toEqual(showSolution);
  });

  it('is never offered by the main button while the tiles are played, which waits', () => {
    const playing = play(owlsPlay, showWall, ...selectGroup(1));
    expect(nextAction(snapshot, competitive, playing)).toBeNull();
    expect(can(playing, showSolution)).toBe(true);
  });

  it('is refused before the wall is shown, once shown, and once it is solved', () => {
    expect(can(play(owlsPlay), showSolution)).toBe(false);
    expect(can(play(owlsPlay, showWall, showSolution), showSolution)).toBe(
      false,
    );
    const solved = play(
      owlsPlay,
      showWall,
      ...selectGroup(0),
      ...selectGroup(1),
      ...selectGroup(2),
    );
    expect(can(solved, showSolution)).toBe(false);
  });
});

describe("a wall's connections", () => {
  // Found 3, 1, then 0, which resolves 2: asked in that order
  const solved = [
    larksPlay,
    showWall,
    ...selectGroup(3),
    ...selectGroup(1),
    ...selectGroup(0),
  ];

  it('are judged only once play on the tiles is over and every group laid out', () => {
    const playing = play(larksPlay, showWall, ...selectGroup(3));
    expect(can(playing, judge(larks, 3, true))).toBe(false);
    expect(can(play(...solved), judge(larks, 3, true))).toBe(true);
    const timedOut = playAt(
      [0, larksPlay],
      [0, showWall],
      [150, { type: 'TIME_UP' }],
    );
    expect(can(timedOut, judge(larks, 0, true))).toBe(false);
  });

  it('are revealed as they are judged, right for 1 and wrong for nothing', () => {
    const state = play(
      ...solved,
      judge(larks, 3, true),
      judge(larks, 1, false),
    );
    expect(wallPlay(state).connectionsRevealed).toBe(2);
    expect(wallPlay(state).verdicts).toEqual([
      { group: 3, teamId: larks.id, correct: true, points: 1 },
      { group: 1, teamId: larks.id, correct: false, points: 0 },
    ]);
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 5],
    ]);
  });

  it('are judged in the order the rows are laid out, for the playing team alone, once each', () => {
    expect(can(play(...solved), judge(larks, 0, true))).toBe(false);
    expect(can(play(...solved), judge(owls, 3, true))).toBe(false);
    expect(
      can(play(...solved, judge(larks, 3, false)), judge(larks, 3, true)),
    ).toBe(false);
  });

  it('can no longer be revealed or hidden apart from judging', () => {
    const state = play(...solved, judge(larks, 3, true));
    expect(can(state, { type: 'REVEAL_CONNECTION' })).toBe(false);
    expect(can(state, { type: 'HIDE_CONNECTION' })).toBe(false);
    expect(
      can(state, { type: 'JUDGE_ANSWER', teamId: larks.id, correct: true }),
    ).toBe(false);
  });

  it('keep the main button waiting until every one is judged', () => {
    const next = (...actions: HostAction[]) =>
      nextAction(snapshot, competitive, play(...solved, ...actions));
    expect(next(judge(larks, 3, true))).toBeNull();
    expect(
      next(
        judge(larks, 3, true),
        judge(larks, 1, true),
        judge(larks, 0, true),
        judge(larks, 2, true),
      ),
    ).toEqual({ type: 'NEXT_QUESTION' });
  });

  it('follow the solution shown after those found', () => {
    const state = play(
      larksPlay,
      showWall,
      ...selectGroup(2),
      showSolution,
      judge(larks, 2, true),
      judge(larks, 0, true),
    );
    expect(wallPlay(state).connectionsRevealed).toBe(2);
    expect(can(state, judge(larks, 3, true))).toBe(false);
  });

  it('score nothing with scoring off', () => {
    const unscored = untimed({ ...competitive, scoring: false });
    expect(scores(unscored(...solved, judge(larks, 3, true)))).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
  });
});

describe("a wall's bonus", () => {
  const solved = [
    larksPlay,
    showWall,
    ...selectGroup(3),
    ...selectGroup(1),
    ...selectGroup(0),
  ];
  const allRight = [3, 1, 0, 2].map((group) => judge(larks, group, true));

  it('scores 2 more with the judgement that names the 4th connection right, once all four groups are found, for 10', () => {
    const state = play(...solved, ...allRight);
    expect(state.decisions.at(-1)!.points).toBe(3);
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 10],
    ]);
  });

  it('scores nothing more with only 3 connections right', () => {
    const state = play(
      ...solved,
      ...allRight.slice(0, 3),
      judge(larks, 2, false),
    );
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 7],
    ]);
  });

  it('is never scored for a wall laid out by Show solution', () => {
    const state = play(
      larksPlay,
      showWall,
      ...selectGroup(3),
      ...selectGroup(1),
      showSolution,
      ...[3, 1, 0, 2].map((group) => judge(larks, group, true)),
    );
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 6],
    ]);
  });

  it('goes with the judgement that completed it when that is undone, leaving its connection revealed', () => {
    const judged = play(...solved, ...allRight);
    const decision = judged.decisions.at(-1)!.sequence;
    const undone = play(...solved, ...allRight, { type: 'UNDO', decision });
    expect(scores(undone)).toEqual([
      ['Owls', 0],
      ['Larks', 7],
    ]);
    expect(wallPlay(undone).connectionsRevealed).toBe(4);
    expect(wallPlay(undone).verdicts.map(({ group }) => group)).toEqual([
      3, 1, 0,
    ]);
    // Judged again, as it can be
    expect(
      scores(
        play(
          ...solved,
          ...allRight,
          { type: 'UNDO', decision },
          judge(larks, 2, true),
        ),
      ),
    ).toEqual([
      ['Owls', 0],
      ['Larks', 10],
    ]);
  });
});

describe('undoing a judgement of a connection', () => {
  const solved = [
    larksPlay,
    showWall,
    ...selectGroup(3),
    ...selectGroup(1),
    ...selectGroup(0),
  ];

  it('voids its points, leaving the connection revealed and the next still asked next', () => {
    const judged = play(...solved, judge(larks, 3, true));
    const decision = judged.decisions.at(-1)!.sequence;
    const undone = play(...solved, judge(larks, 3, true), {
      type: 'UNDO',
      decision,
    });
    expect(scores(undone)).toEqual([
      ['Owls', 0],
      ['Larks', 4],
    ]);
    expect(wallPlay(undone).connectionsRevealed).toBe(1);
    expect(wallPlay(undone).verdicts).toEqual([]);
    expect(can(undone, judge(larks, 1, true))).toBe(true);
    // Judged again, it isn't revealed twice
    const again = play(
      ...solved,
      judge(larks, 3, true),
      { type: 'UNDO', decision },
      judge(larks, 3, false),
    );
    expect(wallPlay(again).connectionsRevealed).toBe(1);
  });

  it('keeps the reveals of judgements voided in turn, so the replay holds', () => {
    const both = [...solved, judge(larks, 3, true), judge(larks, 1, true)];
    const second = play(...both).decisions.at(-1)!.sequence;
    const first = play(...both).decisions.at(-2)!.sequence;
    const state = play(
      ...both,
      { type: 'UNDO', decision: second },
      { type: 'UNDO', decision: first },
    );
    expect(wallPlay(state).connectionsRevealed).toBe(2);
    expect(wallPlay(state).verdicts).toEqual([]);
    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 4],
    ]);
    expect(can(state, judge(larks, 0, true))).toBe(true);
    expect(can(state, judge(larks, 3, true))).toBe(true);
  });
});

describe('selecting a tile', () => {
  it('starts the timer if it is stopped with time left, so tiles are never played untimed', () => {
    const paused = playAt(
      [0, owlsPlay],
      [0, showWall],
      [30, { type: 'PAUSE_TIMER' }],
      [60, select(0)],
    );
    expect(paused.timer.startedAt).not.toBeNull();
    expect(leftAt(paused, 70)).toBe(110);
  });

  it('starts it on coming back to a wall under way, as nothing else would', () => {
    const back = playAt(
      [0, owlsPlay],
      [0, showWall],
      [0, { type: 'GO_TO_QUESTION', round: 0, question: 1 }],
      [10, { type: 'GO_TO_QUESTION', round: 0, question: 0 }],
      [20, select(0)],
    );
    expect(back.timerShown).toBe(true);
    expect(back.timer.startedAt).not.toBeNull();
  });
});

describe('reopening a wall in play', () => {
  it('pauses its timer as of the last save, keeping the groups, selection, mistakes and lives', () => {
    const state = timed(threeLives)(
      [0, owlsPlay],
      [0, showWall],
      ...[
        ...selectGroup(0),
        ...selectGroup(1),
        ...wrongOfTheRest,
        select(2),
      ].map((action) => [30, action] as [number, HostAction]),
      [500, { type: 'PAUSE_AFTER_INTERRUPTION' }],
    );
    expect(state.timer).toEqual({
      durationMs: 150_000,
      remainingMs: 120_000,
      startedAt: null,
    });
    expect(wallPlay(state)).toMatchObject({
      found: [0, 1],
      selected: [2],
      failedAttempts: 1,
      lives: 2,
      frozen: null,
    });
    expect(can(state, { type: 'START_TIMER' }, threeLives)).toBe(true);
  });
});
