import { describe, expect, it } from 'vitest';
import {
  InvalidActionError,
  canTake,
  hostActionSchema,
  initialState,
  nextAction,
  reduce,
  type HostAction,
} from './session.js';
import { CUSTOM_DEFAULT_SETTINGS } from './settings.js';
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

const play = (...actions: HostAction[]) =>
  reduce(snapshot, CUSTOM_DEFAULT_SETTINGS, actions);

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const revealConnection: HostAction = { type: 'REVEAL_CONNECTION' };
const nextQuestion: HostAction = { type: 'NEXT_QUESTION' };
const hideClue: HostAction = { type: 'HIDE_CLUE' };
const hideConnection: HostAction = { type: 'HIDE_CONNECTION' };

describe('a session', () => {
  it('starts on the first question with nothing revealed', () => {
    expect(initialState()).toEqual({
      round: 0,
      question: 0,
      cluesRevealed: 0,
      connectionRevealed: false,
    });
    expect(play()).toEqual(initialState());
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
    ).toEqual({ ...initialState(), question: 1 });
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
