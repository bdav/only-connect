import { describe, expect, it } from 'vitest';
import {
  InvalidActionError,
  type HostAction,
  type LoggedAction,
} from './hostActions.js';
import { type PlayState } from './roundPlay.js';
import {
  currentPlay,
  nextAction,
  reduce,
  type SessionState,
} from './session.js';
import { CUSTOM_DEFAULT_SETTINGS, type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

function sequence(id: string): SnapshotQuestion {
  return {
    id,
    codename: `Codename ${id}`,
    roundType: 'SEQUENCES',
    content: {
      clues: [text('Mercury'), text('Venus'), text('Earth')],
      fourthItem: text('Mars'),
      rule: 'Planets in order from the Sun',
      explanation: 'Accept "the Red Planet"',
    },
  };
}

const snapshot: Snapshot = {
  rounds: [{ type: 'SEQUENCES', questions: [sequence('s1'), sequence('s2')] }],
};

const owls = { id: 't-owls', name: 'Owls' };
const larks = { id: 't-larks', name: 'Larks' };
const competitive: GameSettings = {
  ...CUSTOM_DEFAULT_SETTINGS,
  competition: 'COMPETITIVE',
};

const logged = (...actions: LoggedAction['action'][]) =>
  actions.map((action, index) => ({ action, at: 0, sequence: index + 1 }));

const play = (...actions: LoggedAction['action'][]) =>
  reduce(snapshot, competitive, [owls, larks], logged(...actions));

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const clues = (count: number) => Array<HostAction>(count).fill(revealClue);

const judge = (team: { id: string }, correct: boolean): HostAction => ({
  type: 'JUDGE_ANSWER',
  teamId: team.id,
  correct,
});

const scores = (state: SessionState) =>
  state.teams.map((team) => [team.name, team.score]);

describe('judging a Sequences answer', () => {
  it('scores 5, 3 or 2 for a right answer with 1, 2 or 3 clues showing', () => {
    expect(scores(play(...clues(1), judge(owls, true)))).toEqual([
      ['Owls', 5],
      ['Larks', 0],
    ]);
    expect(scores(play(...clues(2), judge(larks, true)))).toEqual([
      ['Owls', 0],
      ['Larks', 3],
    ]);
    expect(scores(play(...clues(3), judge(owls, true)))).toEqual([
      ['Owls', 2],
      ['Larks', 0],
    ]);
  });

  it('refuses before any clue is showing', () => {
    expect(() => play(judge(owls, true))).toThrow(InvalidActionError);
  });

  it('judges each team at most once, and no more once one is right', () => {
    expect(() =>
      play(revealClue, judge(owls, false), judge(owls, true)),
    ).toThrow(InvalidActionError);
    expect(() =>
      play(revealClue, judge(owls, true), judge(larks, true)),
    ).toThrow(InvalidActionError);
    expect(
      scores(
        play(revealClue, judge(owls, false), revealClue, judge(larks, true)),
      ),
    ).toEqual([
      ['Owls', 0],
      ['Larks', 3],
    ]);
  });
});

describe("revealing a Sequence's clues", () => {
  it('reveals up to 3, in order, and the latest can be hidden again', () => {
    expect(playNow(play(...clues(3))).cluesRevealed).toBe(3);
    expect(
      playNow(play(...clues(3), { type: 'HIDE_CLUE' })).cluesRevealed,
    ).toBe(2);
  });

  it('refuses a 4th clue: the 4th item is the answer', () => {
    expect(() => play(...clues(4))).toThrow(InvalidActionError);
  });
});

/** The current question's play: a Sequence's, as every question here is. */
const playNow = (state: SessionState) =>
  currentPlay(state) as PlayState<'SEQUENCES'>;

const revealAnswer: HostAction = { type: 'REVEAL_ANSWER' };
const hideAnswer: HostAction = { type: 'HIDE_ANSWER' };

describe("revealing a Sequence's answer", () => {
  it('reveals its 4th item and rule together, whether or not every clue is out', () => {
    expect(playNow(play(revealClue, revealAnswer)).answerRevealed).toBe(true);
  });

  it('refuses to reveal it twice, and hides it again', () => {
    expect(() => play(revealAnswer, revealAnswer)).toThrow(InvalidActionError);
    expect(playNow(play(revealAnswer, hideAnswer)).answerRevealed).toBe(false);
  });

  it("refuses to hide it when it isn't out", () => {
    expect(() => play(hideAnswer)).toThrow(InvalidActionError);
  });

  it('still lets a team be judged once it is out, as in Connections', () => {
    expect(scores(play(...clues(2), revealAnswer, judge(owls, true)))).toEqual([
      ['Owls', 3],
      ['Larks', 0],
    ]);
  });

  it('is never revealed by judging: the host does that', () => {
    expect(playNow(play(revealClue, judge(owls, true))).answerRevealed).toBe(
      false,
    );
  });
});

describe("another round type's actions", () => {
  it('are refused in a Sequence: it has no connection', () => {
    expect(() => play({ type: 'REVEAL_CONNECTION' })).toThrow(
      InvalidActionError,
    );
    expect(() => play({ type: 'HIDE_CONNECTION' })).toThrow(InvalidActionError);
  });

  it("refuse a Sequence's in a Connections question", () => {
    const connections: Snapshot = {
      rounds: [
        {
          type: 'CONNECTIONS',
          questions: [
            {
              id: 'c1',
              codename: 'Codename c1',
              roundType: 'CONNECTIONS',
              content: {
                clues: [text('A'), text('B'), text('C'), text('D')],
                connection: 'Letters',
                explanation: '',
              },
            },
          ],
        },
      ],
    };
    const inConnections = (...actions: HostAction[]) =>
      reduce(connections, competitive, [owls, larks], logged(...actions));

    expect(() => inConnections(revealAnswer)).toThrow(InvalidActionError);
    expect(() => inConnections(hideAnswer)).toThrow(InvalidActionError);
  });
});

describe("a Sequence's main button", () => {
  const next = (...actions: HostAction[]) =>
    nextAction(snapshot, competitive, play(...actions));

  it('reveals the clues in turn, then the answer, then moves on', () => {
    expect(next()).toEqual(revealClue);
    expect(next(...clues(2))).toEqual(revealClue);
    expect(next(...clues(3))).toEqual(revealAnswer);
    expect(next(...clues(3), revealAnswer)).toEqual({ type: 'NEXT_QUESTION' });
  });

  it('reveals the clues still hidden once the answer is out early', () => {
    expect(next(revealClue, revealAnswer)).toEqual(revealClue);
  });
});

describe("a Sequence's timer", () => {
  it('waits at 40 seconds, as a Connections question does', () => {
    expect(play().timer).toEqual({
      durationMs: 40_000,
      remainingMs: 40_000,
      startedAt: null,
    });
  });
});
