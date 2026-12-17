import { describe, expect, it } from 'vitest';
import { publicView, type PublicView } from './publicView.js';
import { type HostAction } from './hostActions.js';
import { reduce } from './session.js';
import { CUSTOM_DEFAULT_SETTINGS } from './settings.js';
import { type Snapshot } from './snapshot.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

const snapshot: Snapshot = {
  rounds: [
    {
      type: 'CONNECTIONS',
      questions: [
        {
          id: 'q1',
          codename: 'Frosty Toucan',
          roundType: 'CONNECTIONS',
          content: {
            clues: [
              text('Mercury'),
              text('Venus'),
              text('Earth'),
              text('Mars'),
            ],
            connection: 'Rocky planets',
            explanation: 'The four inner planets',
          },
        },
        {
          id: 'q2',
          codename: 'Sleepy Otter',
          roundType: 'CONNECTIONS',
          content: {
            clues: [text('Red'), text('Amber'), text('Green'), text('Blue')],
            connection: 'Not all traffic lights',
            explanation: 'Blue is the odd one out',
          },
        },
      ],
    },
  ],
};

const teams = [
  { id: 't-owls', name: 'Owls' },
  { id: 't-larks', name: 'Larks' },
];

/** What the audience sees of a Connections question, as these both are. */
const viewAfter = (...actions: HostAction[]) =>
  publicView(
    snapshot,
    reduce(
      snapshot,
      { ...CUSTOM_DEFAULT_SETTINGS, competition: 'COMPETITIVE' },
      teams,
      actions.map((action) => ({ action, at: 0 })),
    ),
  ) as Extract<PublicView, { roundType: 'CONNECTIONS' }>;

/** Everything the view holds, however deep, as one string to search. */
const everything = (value: unknown) => JSON.stringify(value);

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const revealConnection: HostAction = { type: 'REVEAL_CONNECTION' };

describe('publicView', () => {
  it('shows where play is, and nothing of a question not yet started', () => {
    const view = viewAfter();

    expect(view).toEqual({
      round: 0,
      roundType: 'CONNECTIONS',
      question: 0,
      questionsInRound: 2,
      clueCount: 4,
      clues: [],
      connection: null,
      scoreboard: [
        { name: 'Owls', score: 0 },
        { name: 'Larks', score: 0 },
      ],
      timer: null,
    });
    for (const hidden of ['Mercury', 'Venus', 'Earth', 'Mars', 'Rocky']) {
      expect(everything(view)).not.toContain(hidden);
    }
  });

  it('holds the revealed clues, in order, and none after them', () => {
    const view = viewAfter(revealClue, revealClue);

    expect(view.clues).toEqual([text('Mercury'), text('Venus')]);
    expect(everything(view)).not.toContain('Earth');
    expect(everything(view)).not.toContain('Mars');
    expect(view.connection).toBeNull();
  });

  it('holds the connection once revealed, even before every clue', () => {
    expect(viewAfter(revealClue, revealConnection).connection).toBe(
      'Rocky planets',
    );
  });

  it('takes a clue or the connection away again when the host hides it', () => {
    const view = viewAfter(
      revealClue,
      revealClue,
      revealConnection,
      { type: 'HIDE_CLUE' },
      { type: 'HIDE_CONNECTION' },
    );

    expect(view.clues).toEqual([text('Mercury')]);
    expect(everything(view)).not.toContain('Venus');
    expect(everything(view)).not.toContain('Rocky');
  });

  it('never holds the explanation, the codename or any other question', () => {
    const everythingRevealed = viewAfter(
      revealClue,
      revealClue,
      revealClue,
      revealClue,
      revealConnection,
    );

    expect(everythingRevealed.clues).toHaveLength(4);
    for (const secret of [
      'The four inner planets',
      'Frosty Toucan',
      'q1',
      'Red',
      'traffic',
    ]) {
      expect(everything(everythingRevealed)).not.toContain(secret);
    }
  });

  it('follows play to the next question, starting it hidden', () => {
    const view = viewAfter(revealClue, revealConnection, {
      type: 'NEXT_QUESTION',
    });

    expect(view).toMatchObject({ question: 1, clues: [], connection: null });
    expect(everything(view)).not.toContain('Mercury');
    expect(everything(view)).not.toContain('Red');
  });

  it("shows each team's score, in order, and nothing else of judging", () => {
    const view = viewAfter(
      revealClue,
      { type: 'JUDGE_ANSWER', teamId: 't-owls', correct: false },
      revealClue,
      { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: true },
    );

    expect(view.scoreboard).toEqual([
      { name: 'Owls', score: 0 },
      { name: 'Larks', score: 3 },
    ]);
    for (const internal of ['t-owls', 't-larks', 'verdict', 'correct']) {
      expect(everything(view)).not.toContain(internal);
    }
  });

  it('follows an undo and a correction, without listing what was decided', () => {
    const decided: HostAction[] = [
      revealClue,
      { type: 'JUDGE_ANSWER', teamId: 't-owls', correct: true },
      { type: 'CORRECT_SCORE', teamId: 't-larks', points: -2 },
    ];

    const corrected = viewAfter(...decided);
    expect(corrected.scoreboard).toEqual([
      { name: 'Owls', score: 5 },
      { name: 'Larks', score: -2 },
    ]);
    expect(viewAfter(...decided, { type: 'UNDO' }).scoreboard).toEqual([
      { name: 'Owls', score: 5 },
      { name: 'Larks', score: 0 },
    ]);
    for (const internal of ['decisions', 'CORRECT_SCORE', 'JUDGE_ANSWER']) {
      expect(everything(corrected)).not.toContain(internal);
    }
  });

  it('holds the timer once the host has started it, and none before', () => {
    expect(
      viewAfter({ type: 'SET_TIMER', remainingMs: 60_000 }).timer,
    ).toBeNull();
    expect(viewAfter({ type: 'START_TIMER' }).timer).toEqual({
      durationMs: 40_000,
      remainingMs: 40_000,
      startedAt: 0,
    });
    expect(
      viewAfter({ type: 'START_TIMER' }, { type: 'RESET_TIMER' }).timer,
    ).toEqual({ durationMs: 40_000, remainingMs: 40_000, startedAt: null });
    expect(
      viewAfter({ type: 'START_TIMER' }, { type: 'NEXT_QUESTION' }).timer,
    ).toBeNull();
  });
});
