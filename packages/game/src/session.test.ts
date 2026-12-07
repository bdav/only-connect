import { describe, expect, it } from 'vitest';
import {
  InvalidActionError,
  canTake,
  initialState,
  reduce,
  type HostAction,
} from './session.js';
import { CUSTOM_DEFAULT_SETTINGS } from './settings.js';
import { type Snapshot, type SnapshotQuestion } from './snapshot.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

function connections(id: string, { explanation = '' } = {}): SnapshotQuestion {
  return {
    id,
    codename: `Codename ${id}`,
    roundType: 'CONNECTIONS',
    content: {
      clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
      connection: 'Rocky planets',
      explanation,
    },
  };
}

const snapshot: Snapshot = {
  rounds: [
    {
      type: 'CONNECTIONS',
      questions: [
        connections('q1', { explanation: 'The four inner planets' }),
        connections('q2'),
      ],
    },
    { type: 'CONNECTIONS', questions: [connections('q3')] },
  ],
};

const play = (...actions: HostAction[]) =>
  reduce(snapshot, CUSTOM_DEFAULT_SETTINGS, actions);

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const revealConnection: HostAction = { type: 'REVEAL_CONNECTION' };
const revealExplanation: HostAction = { type: 'REVEAL_EXPLANATION' };
const nextQuestion: HostAction = { type: 'NEXT_QUESTION' };

describe('a session', () => {
  it('starts on the first question with nothing revealed', () => {
    expect(initialState()).toEqual({
      round: 0,
      question: 0,
      cluesRevealed: 0,
      connectionRevealed: false,
      explanationRevealed: false,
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

describe('revealing the explanation', () => {
  it('reveals it once the connection is out', () => {
    expect(play(revealConnection, revealExplanation).explanationRevealed).toBe(
      true,
    );
  });

  it('refuses before the connection, which it would give away', () => {
    expect(() => play(revealExplanation)).toThrow(InvalidActionError);
  });

  it('refuses to reveal it twice', () => {
    expect(() =>
      play(revealConnection, revealExplanation, revealExplanation),
    ).toThrow(InvalidActionError);
  });

  it('refuses for a question with no explanation', () => {
    expect(() =>
      play(nextQuestion, revealConnection, revealExplanation),
    ).toThrow(InvalidActionError);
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
    expect(can(revealExplanation)).toBe(false);
    expect(can(revealConnection)).toBe(true);
  });
});
