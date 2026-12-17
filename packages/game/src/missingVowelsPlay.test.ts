import { describe, expect, it } from 'vitest';
import {
  InvalidActionError,
  type HostAction,
  type LoggedAction,
} from './hostActions.js';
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

function category(id: string, name: string, texts: string[]): SnapshotQuestion {
  return {
    id,
    codename: `Codename ${id}`,
    roundType: 'MISSING_VOWELS',
    content: {
      category: name,
      phrases: texts.map((text) => ({ text, puzzle: text })),
      explanation: '',
    },
  };
}

const snapshot: Snapshot = {
  rounds: [
    {
      type: 'MISSING_VOWELS',
      questions: [
        category('mv1', 'Planets', ['MRS', 'VNS', 'JPTR', 'STRN']),
        category('mv2', 'Trees', ['K', 'SH']),
      ],
    },
  ],
};

const owls = { id: 't-owls', name: 'Owls' };
const larks = { id: 't-larks', name: 'Larks' };
const competitive: GameSettings = {
  ...CUSTOM_DEFAULT_SETTINGS,
  competition: 'COMPETITIVE',
};

const logged = (...actions: LoggedAction['action'][]) =>
  actions.map((action, index) => ({ action, at: 0, sequence: index + 1 }));

const playWith =
  (settings: GameSettings) =>
  (...actions: LoggedAction['action'][]) =>
    reduce(snapshot, settings, [owls, larks], logged(...actions));

const play = playWith(competitive);

const nextPhrase: HostAction = { type: 'NEXT_PHRASE' };

const judge = (team: { id: string }, correct: boolean): HostAction => ({
  type: 'JUDGE_ANSWER',
  teamId: team.id,
  correct,
});

const scores = (state: SessionState) =>
  state.teams.map((team) => [team.name, team.score]);

describe('judging a Missing Vowels puzzle', () => {
  it('scores +1 for a right answer', () => {
    expect(scores(play(nextPhrase, judge(owls, true)))).toEqual([
      ['Owls', 1],
      ['Larks', 0],
    ]);
  });
});

describe('judging a wrong answer', () => {
  it('scores nothing with Missing Vowels penalties off, as by default', () => {
    expect(scores(play(nextPhrase, judge(owls, false)))).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
  });

  it('takes 1 away with penalties on, which can leave a score below zero', () => {
    const withPenalties = playWith({
      ...competitive,
      missingVowelsPenalties: true,
    });
    expect(scores(withPenalties(nextPhrase, judge(owls, false)))).toEqual([
      ['Owls', -1],
      ['Larks', 0],
    ]);
  });
});

describe('judging with scoring off', () => {
  it('scores nothing, right or wrong, even with penalties on', () => {
    const unscored = playWith({
      ...competitive,
      scoring: false,
      missingVowelsPenalties: true,
    });
    expect(
      scores(unscored(nextPhrase, judge(owls, false), judge(larks, true))),
    ).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
  });
});

describe('who can be judged on a puzzle', () => {
  it('refuses before the first puzzle is out', () => {
    expect(() => play(judge(owls, true))).toThrow(InvalidActionError);
  });

  it('judges each team at most once, and no more once one is right', () => {
    expect(() =>
      play(nextPhrase, judge(owls, false), judge(owls, true)),
    ).toThrow(InvalidActionError);
    expect(() =>
      play(nextPhrase, judge(owls, true), judge(larks, true)),
    ).toThrow(InvalidActionError);
    expect(
      scores(play(nextPhrase, judge(owls, false), judge(larks, true))),
    ).toEqual([
      ['Owls', 0],
      ['Larks', 1],
    ]);
  });

  it('judges every team afresh on the next puzzle', () => {
    expect(
      scores(
        play(nextPhrase, judge(owls, true), nextPhrase, judge(owls, true)),
      ),
    ).toEqual([
      ['Owls', 2],
      ['Larks', 0],
    ]);
  });
});

/** The current question's play: a category's, as every question here is. */
const playNow = (state: SessionState) =>
  currentPlay(state) as PlayState<'MISSING_VOWELS'>;

const revealPhrase: HostAction = { type: 'REVEAL_PHRASE' };
const hidePhrase: HostAction = { type: 'HIDE_PHRASE' };

describe("moving through a category's puzzles", () => {
  it('opens with no puzzle out, then shows them one at a time', () => {
    expect(playNow(play()).puzzlesShown).toBe(0);
    expect(playNow(play(nextPhrase, nextPhrase)).puzzlesShown).toBe(2);
  });

  it('moves on whether or not the phrase was revealed', () => {
    expect(
      playNow(play(nextPhrase, revealPhrase, nextPhrase, nextPhrase))
        .puzzlesShown,
    ).toBe(3);
  });

  it('refuses to move past the last phrase', () => {
    expect(() => play(...Array<HostAction>(5).fill(nextPhrase))).toThrow(
      InvalidActionError,
    );
  });
});

describe("revealing a puzzle's phrase", () => {
  it('reveals it, and hides it again after a misclick', () => {
    expect(playNow(play(nextPhrase, revealPhrase)).phraseRevealed).toBe(true);
    expect(
      playNow(play(nextPhrase, revealPhrase, hidePhrase)).phraseRevealed,
    ).toBe(false);
  });

  it('refuses before a puzzle is out, twice over, or hiding one not out', () => {
    expect(() => play(revealPhrase)).toThrow(InvalidActionError);
    expect(() => play(nextPhrase, revealPhrase, revealPhrase)).toThrow(
      InvalidActionError,
    );
    expect(() => play(nextPhrase, hidePhrase)).toThrow(InvalidActionError);
  });

  it("keeps the next puzzle's phrase hidden", () => {
    expect(
      playNow(play(nextPhrase, revealPhrase, nextPhrase)).phraseRevealed,
    ).toBe(false);
  });

  it('is never revealed by judging: the host does that', () => {
    expect(playNow(play(nextPhrase, judge(owls, true))).phraseRevealed).toBe(
      false,
    );
  });

  it('still lets a team be judged once it is out', () => {
    expect(scores(play(nextPhrase, revealPhrase, judge(larks, true)))).toEqual([
      ['Owls', 0],
      ['Larks', 1],
    ]);
  });
});

describe("a category's main button", () => {
  const next = (...actions: HostAction[]) =>
    nextAction(snapshot, competitive, play(...actions));

  it('shows a puzzle, reveals its phrase, then shows the next', () => {
    expect(next()).toEqual(nextPhrase);
    expect(next(nextPhrase)).toEqual(revealPhrase);
    expect(next(nextPhrase, revealPhrase)).toEqual(nextPhrase);
  });

  it('moves to the next question once the last phrase is out', () => {
    const allFour = Array<HostAction>(4).fill(nextPhrase);
    expect(next(...allFour)).toEqual(revealPhrase);
    expect(next(...allFour, revealPhrase)).toEqual({ type: 'NEXT_QUESTION' });
  });
});

describe("another round type's actions", () => {
  it('are refused in a Missing Vowels question', () => {
    for (const type of [
      'REVEAL_CLUE',
      'HIDE_CLUE',
      'REVEAL_CONNECTION',
      'REVEAL_ANSWER',
    ] as const) {
      expect(() => play(nextPhrase, { type })).toThrow(InvalidActionError);
    }
  });

  it("refuse a category's in a Sequence", () => {
    const sequences: Snapshot = {
      rounds: [
        {
          type: 'SEQUENCES',
          questions: [
            {
              id: 's1',
              codename: 'Codename s1',
              roundType: 'SEQUENCES',
              content: {
                clues: ['A', 'B', 'C'].map((text) => ({
                  kind: 'text' as const,
                  text,
                })),
                fourthItem: { kind: 'text', text: 'D' },
                rule: 'Letters',
                explanation: '',
              },
            },
          ],
        },
      ],
    };
    for (const action of [nextPhrase, revealPhrase, hidePhrase]) {
      expect(() =>
        reduce(sequences, competitive, [owls, larks], logged(action)),
      ).toThrow(InvalidActionError);
    }
  });
});

describe("the round's clock", () => {
  const twoMinutes = { durationMs: 120_000, remainingMs: 120_000 };

  /** Actions taken a second apart, from the first at 1 s */
  const timed = (snapshotted: Snapshot, ...actions: HostAction[]) =>
    reduce(
      snapshotted,
      competitive,
      [owls, larks],
      actions.map((action, index) => ({
        action,
        at: (index + 1) * 1_000,
        sequence: index + 1,
      })),
    );

  const start: HostAction = { type: 'START_TIMER' };
  const pause: HostAction = { type: 'PAUSE_TIMER' };
  const nextQuestion: HostAction = { type: 'NEXT_QUESTION' };

  it('waits at 2 minutes as the category opens, before any puzzle is out', () => {
    expect(play().timer).toEqual({ ...twoMinutes, startedAt: null });
  });

  it('carries on from one category to the next in the round, still shown', () => {
    const state = timed(snapshot, nextPhrase, nextQuestion);
    expect(state.question).toBe(1);
    expect(state.timer).toEqual({ ...twoMinutes, startedAt: 1_000 });
    expect(state.timerShown).toBe(true);
  });

  it('carries on going to, or skipping to, another category in the round', () => {
    const goTo: HostAction = { type: 'GO_TO_QUESTION', round: 0, question: 1 };
    expect(timed(snapshot, nextPhrase, pause, goTo).timer).toEqual({
      ...twoMinutes,
      remainingMs: 119_000,
      startedAt: null,
    });
    expect(
      timed(snapshot, nextPhrase, { type: 'SKIP_QUESTION' }).timer.startedAt,
    ).toBe(1_000);
  });

  const connections: SnapshotQuestion = {
    id: 'c1',
    codename: 'Codename c1',
    roundType: 'CONNECTIONS',
    content: {
      clues: ['A', 'B', 'C', 'D'].map((text) => ({
        kind: 'text' as const,
        text,
      })),
      connection: 'Letters',
      explanation: '',
    },
  };

  it('starts afresh as play arrives at the round from another', () => {
    const mixed: Snapshot = {
      rounds: [
        { type: 'CONNECTIONS', questions: [connections] },
        snapshot.rounds[0]!,
      ],
    };
    const state = timed(mixed, start, nextQuestion);
    expect(state.round).toBe(1);
    expect(state.timer).toEqual({ ...twoMinutes, startedAt: null });
    expect(state.timerShown).toBe(false);

    // And again on coming back to it
    const back = timed(
      mixed,
      nextQuestion,
      nextPhrase,
      { type: 'GO_TO_QUESTION', round: 0, question: 0 },
      { type: 'GO_TO_QUESTION', round: 1, question: 1 },
    );
    expect(back.timer).toEqual({ ...twoMinutes, startedAt: null });
  });

  it("leaves the round's clock behind for the next round's own", () => {
    const mixed: Snapshot = {
      rounds: [
        {
          type: 'MISSING_VOWELS',
          questions: [snapshot.rounds[0]!.questions[1]!],
        },
        { type: 'CONNECTIONS', questions: [connections] },
      ],
    };
    const state = timed(mixed, nextPhrase, nextQuestion);
    expect(state.timer).toEqual({
      durationMs: 40_000,
      remainingMs: 40_000,
      startedAt: null,
    });
    expect(state.timerShown).toBe(false);
  });
  describe('started by showing a puzzle', () => {
    const reveal: HostAction = { type: 'REVEAL_PHRASE' };

    it("starts as the round's first puzzle appears, at that action's time", () => {
      const state = timed(snapshot, nextPhrase);
      expect(state.timer).toEqual({ ...twoMinutes, startedAt: 1_000 });
      expect(state.timerShown).toBe(true);
    });

    it('keeps running as later puzzles appear', () => {
      expect(timed(snapshot, nextPhrase, nextPhrase).timer).toEqual({
        ...twoMinutes,
        startedAt: 1_000,
      });
    });

    it('starts again on the next puzzle after the host paused it, from what it had left', () => {
      const state = timed(snapshot, nextPhrase, pause, reveal, nextPhrase);
      expect(state.timer).toEqual({
        ...twoMinutes,
        remainingMs: 119_000,
        startedAt: 4_000,
      });
    });

    it('stays paused while only a phrase is revealed', () => {
      expect(timed(snapshot, nextPhrase, pause, reveal).timer.startedAt).toBe(
        null,
      );
    });

    it("isn't started again once time is up", () => {
      const state = timed(
        snapshot,
        { type: 'SET_TIMER', remainingMs: 1_000 },
        nextPhrase,
        { type: 'TIME_UP' },
        nextPhrase,
      );
      expect(state.timer).toMatchObject({ remainingMs: 0, startedAt: null });
    });

    it("starts on the next category's first puzzle if the host paused it", () => {
      const state = timed(
        snapshot,
        nextPhrase,
        pause,
        nextQuestion,
        nextPhrase,
      );
      expect(state.question).toBe(1);
      expect(state.timer).toEqual({
        ...twoMinutes,
        remainingMs: 119_000,
        startedAt: 4_000,
      });
    });

    it('is left alone by undo, which voids only scoring decisions', () => {
      const state = reduce(
        snapshot,
        competitive,
        [owls, larks],
        [
          { action: nextPhrase, at: 1_000, sequence: 1 },
          { action: judge(owls, true), at: 2_000, sequence: 2 },
          { action: { type: 'UNDO', decision: 2 }, at: 3_000, sequence: 3 },
        ],
      );
      expect(state.timer.startedAt).toBe(1_000);
      expect(scores(state)).toEqual([
        ['Owls', 0],
        ['Larks', 0],
      ]);
    });
  });
  describe('with no Start: it starts by itself', () => {
    const can = (action: HostAction, ...before: HostAction[]) =>
      canTake(snapshot, competitive, timed(snapshot, ...before), action, 0);

    it('refuses Start before the first puzzle has started it', () => {
      expect(can(start)).toBe(false);
      expect(() => timed(snapshot, start)).toThrow(InvalidActionError);
    });

    it('takes Start as Resume once a puzzle has started it and the host paused it', () => {
      expect(can(start, nextPhrase, pause)).toBe(true);
      expect(timed(snapshot, nextPhrase, pause, start).timer).toEqual({
        ...twoMinutes,
        remainingMs: 119_000,
        startedAt: 3_000,
      });
    });

    it('leaves a reset clock stopped at its full time, still shown, for Resume or the next puzzle', () => {
      const reset = timed(snapshot, nextPhrase, { type: 'RESET_TIMER' });
      expect(reset.timer).toEqual({ ...twoMinutes, startedAt: null });
      expect(reset.timerShown).toBe(true);
      expect(can(start, nextPhrase, { type: 'RESET_TIMER' })).toBe(true);
    });

    it('carries on across the round, so Resume works in its next category', () => {
      expect(can(start, nextPhrase, pause, nextQuestion)).toBe(true);
    });

    it('refuses Start again as play arrives at the round from another, until a puzzle shows', () => {
      const connections: SnapshotQuestion = {
        id: 'c1',
        codename: 'Codename c1',
        roundType: 'CONNECTIONS',
        content: {
          clues: ['A', 'B', 'C', 'D'].map((text) => ({
            kind: 'text' as const,
            text,
          })),
          connection: 'Letters',
          explanation: '',
        },
      };
      const mixed: Snapshot = {
        rounds: [
          { type: 'CONNECTIONS', questions: [connections] },
          snapshot.rounds[0]!,
        ],
      };
      const inMixed = (...before: HostAction[]) =>
        canTake(mixed, competitive, timed(mixed, ...before), start, 0);

      // Connections keeps its Start
      expect(inMixed()).toBe(true);
      expect(inMixed(start, nextQuestion)).toBe(false);
    });

    it('takes Start on coming back to a category already under way, as no puzzle may be left to start it', () => {
      const mixed: Snapshot = {
        rounds: [
          snapshot.rounds[0]!,
          {
            type: 'CONNECTIONS',
            questions: [
              {
                id: 'c1',
                codename: 'Codename c1',
                roundType: 'CONNECTIONS',
                content: {
                  clues: ['A', 'B', 'C', 'D'].map((text) => ({
                    kind: 'text' as const,
                    text,
                  })),
                  connection: 'Letters',
                  explanation: '',
                },
              },
            ],
          },
        ],
      };
      const away: HostAction = {
        type: 'GO_TO_QUESTION',
        round: 1,
        question: 0,
      };
      const back: HostAction = {
        type: 'GO_TO_QUESTION',
        round: 0,
        question: 0,
      };
      const allFour = Array<HostAction>(4).fill(nextPhrase);
      const returned = timed(mixed, ...allFour, away, back);

      expect(returned.timerShown).toBe(false);
      expect(canTake(mixed, competitive, returned, start, 0)).toBe(true);
      expect(timed(mixed, ...allFour, away, back, start).timer.startedAt).toBe(
        7_000,
      );
    });
  });
});
