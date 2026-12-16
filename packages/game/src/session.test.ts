import { describe, expect, it } from 'vitest';
import {
  InvalidActionError,
  canTake,
  hostActionSchema,
  initialState,
  nextAction,
  reduce,
  type HostAction,
  type SessionState,
} from './session.js';
import { CUSTOM_DEFAULT_SETTINGS, type GameSettings } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

function connections(id: string): SnapshotQuestion {
  return {
    id,
    codename: `Codename ${id}`,
    roundType: 'CONNECTIONS',
    content: {
      clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
      connection: 'Rocky planets',
      explanation: 'The four inner planets',
    },
  };
}

const snapshot: Snapshot = {
  rounds: [
    {
      type: 'CONNECTIONS',
      questions: [connections('q1'), connections('q2')],
    },
    { type: 'CONNECTIONS', questions: [connections('q3')] },
  ],
};

const owls = { id: 't-owls', name: 'Owls' };
const larks = { id: 't-larks', name: 'Larks' };
const competitive: GameSettings = {
  ...CUSTOM_DEFAULT_SETTINGS,
  competition: 'COMPETITIVE',
};

const play = (...actions: HostAction[]) =>
  reduce(snapshot, competitive, [owls, larks], actions);

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const revealConnection: HostAction = { type: 'REVEAL_CONNECTION' };
const nextQuestion: HostAction = { type: 'NEXT_QUESTION' };
const hideClue: HostAction = { type: 'HIDE_CLUE' };
const hideConnection: HostAction = { type: 'HIDE_CONNECTION' };

describe('a session', () => {
  it('starts on the first question with nothing revealed and no score', () => {
    expect(initialState([owls, larks])).toEqual({
      round: 0,
      question: 0,
      cluesRevealed: 0,
      connectionRevealed: false,
      teams: [
        { id: 't-owls', name: 'Owls', score: 0 },
        { id: 't-larks', name: 'Larks', score: 0 },
      ],
      verdicts: [],
      decisions: [],
    });
    expect(play()).toEqual(initialState([owls, larks]));
  });
});

const judge = (team: { id: string }, correct: boolean): HostAction => ({
  type: 'JUDGE_ANSWER',
  teamId: team.id,
  correct,
});

const scores = (state: SessionState) =>
  state.teams.map((team) => [team.name, team.score]);

describe('judging a Connections answer', () => {
  it('scores 5, 3, 2 or 1 for a right answer with 1, 2, 3 or 4 clues showing', () => {
    const clues = (count: number) => Array<HostAction>(count).fill(revealClue);

    expect(scores(play(...clues(1), judge(owls, true)))).toEqual([
      ['Owls', 5],
      ['Larks', 0],
    ]);
    expect(scores(play(...clues(2), judge(larks, true)))).toEqual([
      ['Owls', 0],
      ['Larks', 3],
    ]);
    expect(scores(play(...clues(3), judge(owls, true)))[0]).toEqual([
      'Owls',
      2,
    ]);
    expect(scores(play(...clues(4), judge(owls, true)))[0]).toEqual([
      'Owls',
      1,
    ]);
  });

  it('scores nothing for a wrong answer, and play goes on', () => {
    const state = play(revealClue, judge(owls, false));

    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
    expect(state.verdicts).toEqual([
      { teamId: 't-owls', correct: false, points: 0 },
    ]);
    expect(play(revealClue, judge(owls, false), revealClue).cluesRevealed).toBe(
      2,
    );
    expect(play(revealClue, judge(owls, false), nextQuestion).question).toBe(1);
  });

  it('lets the other team answer after a wrong one, scoring by the clues showing then', () => {
    const state = play(
      revealClue,
      judge(owls, false),
      revealClue,
      revealClue,
      judge(larks, true),
    );

    expect(scores(state)).toEqual([
      ['Owls', 0],
      ['Larks', 2],
    ]);
  });

  it('judges each team at most once a question', () => {
    expect(() =>
      play(revealClue, judge(owls, false), revealClue, judge(owls, true)),
    ).toThrow(InvalidActionError);
  });

  it('judges no more once a team is right', () => {
    expect(() =>
      play(revealClue, judge(owls, true), judge(larks, true)),
    ).toThrow(InvalidActionError);
  });

  it('refuses before any clue is showing', () => {
    expect(() => play(judge(owls, true))).toThrow(InvalidActionError);
  });

  it('refuses a team not in the session', () => {
    expect(() => play(revealClue, judge({ id: 't-wrens' }, true))).toThrow(
      InvalidActionError,
    );
  });

  it('never reveals the connection; the host does', () => {
    expect(play(revealClue, judge(owls, true)).connectionRevealed).toBe(false);
  });

  it('keeps the points judged when a clue is hidden again', () => {
    const state = play(revealClue, revealClue, judge(owls, true), hideClue);

    expect(state.cluesRevealed).toBe(1);
    expect(scores(state)[0]).toEqual(['Owls', 3]);
  });

  it('keeps the scores on the next question, where every team can answer again', () => {
    const state = play(
      revealClue,
      judge(owls, true),
      nextQuestion,
      revealClue,
      revealClue,
      judge(owls, true),
    );

    expect(state.verdicts).toEqual([
      { teamId: 't-owls', correct: true, points: 3 },
    ]);
    expect(scores(state)[0]).toEqual(['Owls', 8]);
  });

  it('works the same for one cooperative team', () => {
    const together = { id: 't-all', name: 'Everyone' };
    const state = reduce(
      snapshot,
      CUSTOM_DEFAULT_SETTINGS,
      [together],
      [revealClue, revealClue, judge(together, true)],
    );

    expect(scores(state)).toEqual([['Everyone', 3]]);
  });
});

const award = (team: { id: string }, points: number): HostAction => ({
  type: 'AWARD_POINTS',
  teamId: team.id,
  points,
});

describe('awarding points by hand', () => {
  it('adds them to the team, whatever has been judged', () => {
    expect(scores(play(award(larks, 2)))).toEqual([
      ['Owls', 0],
      ['Larks', 2],
    ]);
    expect(
      scores(
        play(revealClue, judge(owls, true), award(owls, 1), award(larks, 1)),
      ),
    ).toEqual([
      ['Owls', 6],
      ['Larks', 1],
    ]);
  });

  it('leaves judging as it was', () => {
    const state = play(revealClue, award(owls, 1), judge(owls, true));

    expect(state.verdicts).toEqual([
      { teamId: 't-owls', correct: true, points: 5 },
    ]);
  });

  it('refuses a team not in the session', () => {
    expect(() => play(award({ id: 't-wrens' }, 1))).toThrow(InvalidActionError);
  });

  it('takes only a whole number of points, at least 1', () => {
    const awarding = (points: number) =>
      hostActionSchema.safeParse({
        type: 'AWARD_POINTS',
        teamId: 't-owls',
        points,
      }).success;

    expect(awarding(3)).toBe(true);
    for (const points of [0, -1, 1.5]) {
      expect(awarding(points)).toBe(false);
    }
  });
});

const undo: HostAction = { type: 'UNDO' };

describe('undoing a scoring decision', () => {
  it('voids a judgement: its points go, and the team can be judged again', () => {
    expect(play(revealClue, judge(owls, true), undo)).toEqual(play(revealClue));
    expect(
      scores(play(revealClue, judge(owls, true), undo, judge(larks, true))),
    ).toEqual([
      ['Owls', 0],
      ['Larks', 5],
    ]);
  });

  it('voids the two latest decisions when taken twice, in order', () => {
    const decided = [
      revealClue,
      judge(owls, false),
      judge(larks, true),
      award(owls, 2),
    ];

    expect(scores(play(...decided, undo))).toEqual([
      ['Owls', 0],
      ['Larks', 5],
    ]);
    const twice = play(...decided, undo, undo);
    expect(scores(twice)).toEqual([
      ['Owls', 0],
      ['Larks', 0],
    ]);
    expect(twice.verdicts).toEqual([
      { teamId: 't-owls', correct: false, points: 0 },
    ]);
  });

  it('passes over what is already voided, to the latest that still counts', () => {
    const state = play(
      award(owls, 1),
      award(owls, 2),
      undo,
      award(owls, 4),
      undo,
      undo,
    );

    expect(scores(state)[0]).toEqual(['Owls', 0]);
  });

  it('leaves reveals and navigation alone, reaching back to an earlier question', () => {
    const state = play(
      revealClue,
      revealClue,
      judge(owls, true),
      revealConnection,
      nextQuestion,
      revealClue,
      undo,
    );

    expect(state).toEqual(
      play(revealClue, revealClue, revealConnection, nextQuestion, revealClue),
    );
    expect(state).toMatchObject({ question: 1, cluesRevealed: 1 });
  });

  it('keeps the points of a judgement made after an undone one', () => {
    const state = play(
      revealClue,
      judge(owls, true),
      undo,
      revealClue,
      judge(owls, true),
      hideClue,
    );

    expect(scores(state)[0]).toEqual(['Owls', 3]);
  });

  it('is refused with nothing left to void', () => {
    expect(() => play(undo)).toThrow(InvalidActionError);
    expect(() => play(revealClue, revealConnection, undo)).toThrow(
      InvalidActionError,
    );
    expect(() => play(award(owls, 1), undo, undo)).toThrow(InvalidActionError);
  });

  it('can be taken only while a decision is left to void', () => {
    const can = (...actions: HostAction[]) =>
      canTake(snapshot, competitive, play(...actions), undo);

    expect(can()).toBe(false);
    expect(can(revealClue)).toBe(false);
    expect(can(revealClue, judge(owls, false))).toBe(true);
    expect(can(award(owls, 1), nextQuestion)).toBe(true);
    expect(can(award(owls, 1), award(owls, 1), undo)).toBe(true);
    expect(can(award(owls, 1), undo)).toBe(false);
  });
});

const correctScore = (team: { id: string }, points: number): HostAction => ({
  type: 'CORRECT_SCORE',
  teamId: team.id,
  points,
});

describe('correcting a score by hand', () => {
  it('adds or takes away points, below zero too, leaving judging as it was', () => {
    const state = play(
      revealClue,
      judge(owls, true),
      correctScore(owls, -2),
      correctScore(larks, -3),
      correctScore(larks, 1),
    );

    expect(scores(state)).toEqual([
      ['Owls', 3],
      ['Larks', -2],
    ]);
    expect(state.verdicts).toEqual([
      { teamId: 't-owls', correct: true, points: 5 },
    ]);
  });

  it('can be undone, listed as what it was', () => {
    const corrected = play(award(owls, 1), correctScore(owls, -4));

    expect(corrected.decisions.at(-1)).toEqual({
      type: 'CORRECT_SCORE',
      teamId: 't-owls',
      points: -4,
      round: 0,
      question: 0,
    });
    expect(play(award(owls, 1), correctScore(owls, -4), undo)).toEqual(
      play(award(owls, 1)),
    );
  });

  it('refuses a team not in the session', () => {
    expect(() => play(correctScore({ id: 't-wrens' }, 1))).toThrow(
      InvalidActionError,
    );
  });

  it('takes only a whole number of points from -100 to 100, and not 0', () => {
    const correcting = (points: number) =>
      hostActionSchema.safeParse(correctScore(owls, points)).success;

    for (const points of [-100, -1, 1, 100]) {
      expect(correcting(points)).toBe(true);
    }
    for (const points of [-101, -1.5, 0, 0.5, 101]) {
      expect(correcting(points)).toBe(false);
    }
  });
});

describe('the scoring decisions', () => {
  it('lists what was decided, for which team, its points and its question, oldest first', () => {
    const state = play(
      revealClue,
      judge(owls, false),
      revealClue,
      judge(larks, true),
      nextQuestion,
      award(owls, 2),
    );

    expect(state.decisions).toEqual([
      {
        type: 'JUDGE_ANSWER',
        correct: false,
        teamId: 't-owls',
        points: 0,
        round: 0,
        question: 0,
      },
      {
        type: 'JUDGE_ANSWER',
        correct: true,
        teamId: 't-larks',
        points: 3,
        round: 0,
        question: 0,
      },
      {
        type: 'AWARD_POINTS',
        teamId: 't-owls',
        points: 2,
        round: 0,
        question: 1,
      },
    ]);
  });

  it('leaves out the voided ones', () => {
    const state = play(award(owls, 1), award(larks, 2), undo);

    expect(state.decisions).toEqual([
      expect.objectContaining({ teamId: 't-owls', points: 1 }),
    ]);
  });
});

describe("the session's settings", () => {
  it('score nothing for a right answer when scoring is off', () => {
    const state = reduce(
      snapshot,
      { ...competitive, scoring: false },
      [owls, larks],
      [revealClue, judge(owls, true)],
    );

    expect(scores(state)[0]).toEqual(['Owls', 0]);
    expect(state.verdicts).toEqual([
      { teamId: 't-owls', correct: true, points: 0 },
    ]);
  });
});

describe('revealing the next clue', () => {
  it('reveals one clue at a time', () => {
    expect(play(revealClue).cluesRevealed).toBe(1);
    expect(play(revealClue, revealClue, revealClue).cluesRevealed).toBe(3);
  });

  it('refuses a 5th clue', () => {
    expect(() =>
      play(revealClue, revealClue, revealClue, revealClue, revealClue),
    ).toThrow(InvalidActionError);
  });
});

describe('revealing the connection', () => {
  it('reveals it, whether or not every clue is out', () => {
    expect(play(revealClue, revealConnection)).toMatchObject({
      cluesRevealed: 1,
      connectionRevealed: true,
    });
  });

  it('refuses to reveal it twice', () => {
    expect(() => play(revealConnection, revealConnection)).toThrow(
      InvalidActionError,
    );
  });
});

describe('hiding a reveal again', () => {
  it('hides the latest clue revealed, so clues stay in order', () => {
    expect(play(revealClue, revealClue, hideClue).cluesRevealed).toBe(1);
  });

  it('refuses to hide a clue when none is out', () => {
    expect(() => play(hideClue)).toThrow(InvalidActionError);
  });

  it('hides the connection', () => {
    expect(play(revealConnection, hideConnection).connectionRevealed).toBe(
      false,
    );
  });

  it("refuses to hide the connection when it isn't out", () => {
    expect(() => play(hideConnection)).toThrow(InvalidActionError);
  });
});

describe('the explanation', () => {
  it("is the host's note, so there's no action to reveal it", () => {
    expect(
      hostActionSchema.safeParse({ type: 'REVEAL_EXPLANATION' }).success,
    ).toBe(false);
  });
});

describe('moving to the next question', () => {
  it('moves on in the round, with nothing of the next one revealed', () => {
    expect(
      play(revealClue, revealClue, revealConnection, nextQuestion),
    ).toEqual({ ...initialState([owls, larks]), question: 1 });
  });

  it('refuses at the end of a round', () => {
    expect(() => play(nextQuestion, nextQuestion)).toThrow(InvalidActionError);
  });
});

describe('whether an action can be taken now', () => {
  it('follows the same rules as taking it', () => {
    const state = play(revealClue, revealClue, revealClue, revealClue);
    const can = (action: HostAction) =>
      canTake(snapshot, CUSTOM_DEFAULT_SETTINGS, state, action);

    expect(can(revealClue)).toBe(false);
    expect(can(revealConnection)).toBe(true);
  });

  it('offers judging each team until one is right', () => {
    const can = (state: SessionState, action: HostAction) =>
      canTake(snapshot, competitive, state, action);
    const afterAWrongOne = play(revealClue, judge(owls, false));
    const afterARightOne = play(revealClue, judge(owls, true));

    expect(can(afterAWrongOne, judge(owls, true))).toBe(false);
    expect(can(afterAWrongOne, judge(larks, true))).toBe(true);
    expect(can(afterARightOne, judge(larks, false))).toBe(false);
    expect(can(afterARightOne, award(larks, 1))).toBe(true);
  });
});

describe('what to do next', () => {
  const next = (...actions: HostAction[]) =>
    nextAction(snapshot, CUSTOM_DEFAULT_SETTINGS, play(...actions));

  it('reveals the clues in turn, then the connection, then moves on', () => {
    expect(next()).toEqual(revealClue);
    expect(next(revealClue, revealClue, revealClue)).toEqual(revealClue);
    expect(next(revealClue, revealClue, revealClue, revealClue)).toEqual(
      revealConnection,
    );
    expect(
      next(revealClue, revealClue, revealClue, revealClue, revealConnection),
    ).toEqual(nextQuestion);
  });

  it('reveals the clues still hidden once the connection is out early', () => {
    expect(next(revealClue, revealConnection)).toEqual(revealClue);
  });

  it('has nothing next at the end of the round', () => {
    expect(
      next(
        nextQuestion,
        revealClue,
        revealClue,
        revealClue,
        revealClue,
        revealConnection,
      ),
    ).toBeNull();
  });
});
