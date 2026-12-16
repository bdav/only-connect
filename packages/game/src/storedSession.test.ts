import { describe, expect, it } from 'vitest';
import {
  readState,
  storeState,
  takeAction,
  type StoredAction,
} from './storedSession.js';
import {
  InvalidActionError,
  type ScoringDecision,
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
      explanation: '',
    },
  };
}

const snapshot: Snapshot = {
  rounds: [
    { type: 'CONNECTIONS', questions: [connections('q1'), connections('q2')] },
  ],
};
const settings: GameSettings = {
  ...CUSTOM_DEFAULT_SETTINGS,
  competition: 'COMPETITIVE',
};

const began = Date.parse('2026-12-16T20:00:00.000Z');

/** A row of the Action Log, as stored, `seconds` after the session began. */
const row = (
  seconds: number,
  type: string,
  payload: object = {},
): StoredAction => ({
  type,
  payload,
  createdAt: new Date(began + seconds * 1000),
});

/** One right answer for the Owls on the first clue: 5 points. */
const owlsRight = [
  row(0, 'REVEAL_CLUE'),
  row(5, 'JUDGE_ANSWER', { teamId: 't-owls', correct: true }),
];

/** The state that log leads to, as it was saved once teams were scored. */
const scoredBeforeUndo = {
  round: 0,
  question: 0,
  cluesRevealed: 1,
  connectionRevealed: false,
  teams: [
    { id: 't-owls', name: 'Owls', score: 5 },
    { id: 't-larks', name: 'Larks', score: 0 },
  ],
  verdicts: [{ teamId: 't-owls', correct: true, points: 5 }],
};

const owlsDecision: ScoringDecision = {
  type: 'JUDGE_ANSWER',
  teamId: 't-owls',
  correct: true,
  points: 5,
  round: 0,
  question: 0,
};

const waitingTimer = {
  durationMs: 40_000,
  remainingMs: 40_000,
  startedAt: null,
};

describe('reading a state saved by an older version', () => {
  it('gives one from before the timer a fresh one, its score and decisions kept', () => {
    const state = { ...scoredBeforeUndo, decisions: [owlsDecision] };

    expect(readState({ snapshot, settings, state, log: owlsRight })).toEqual({
      ...state,
      timer: waitingTimer,
      timerShown: false,
    });
  });

  it("lists the decisions of one from before undo, from its log's", () => {
    expect(
      readState({
        snapshot,
        settings,
        state: scoredBeforeUndo,
        log: owlsRight,
      }),
    ).toEqual({
      ...scoredBeforeUndo,
      decisions: [owlsDecision],
      timer: waitingTimer,
      timerShown: false,
    });
  });

  it('keeps one from before teams where it was, though its log holds an action since dropped', () => {
    const state = {
      round: 0,
      question: 1,
      cluesRevealed: 2,
      connectionRevealed: false,
      teams: [],
      verdicts: [],
    };

    expect(
      readState({
        snapshot,
        settings,
        state,
        log: [
          row(0, 'REVEAL_EXPLANATION'),
          row(1, 'NEXT_QUESTION'),
          row(2, 'REVEAL_CLUE'),
          row(3, 'REVEAL_CLUE'),
        ],
      }),
    ).toEqual({
      ...state,
      decisions: [],
      timer: waitingTimer,
      timerShown: false,
    });
  });
});

describe('a state saved by this version', () => {
  const state: SessionState = {
    ...scoredBeforeUndo,
    cluesRevealed: 3,
    decisions: [],
    timer: waitingTimer,
    timerShown: false,
  };

  it('is read back as it was saved, without replaying the log', () => {
    expect(
      readState({
        snapshot,
        settings,
        state: storeState(state),
        log: owlsRight,
      }),
    ).toEqual(state);
  });

  it('is replayed once its version is no longer the current one', () => {
    const stored = storeState(state);

    expect(
      readState({
        snapshot,
        settings,
        state: { ...stored, version: stored.version - 1 },
        log: owlsRight,
      }),
    ).toEqual({ ...state, cluesRevealed: 1, decisions: [owlsDecision] });
  });
});

describe('taking an action', () => {
  const scored: SessionState = {
    ...scoredBeforeUndo,
    decisions: [owlsDecision],
    timer: waitingTimer,
    timerShown: false,
  };
  const session = {
    snapshot,
    settings,
    state: storeState(scored),
    log: owlsRight,
  };

  it('gives the state it leads to, by the time it was taken', () => {
    expect(takeAction(session, { type: 'START_TIMER' }, began + 9_000)).toEqual(
      {
        ...scored,
        timer: { ...waitingTimer, startedAt: began + 9_000 },
        timerShown: true,
      },
    );
  });

  it('undoes the latest decision that counts in the log, however long ago', () => {
    const moved = storeState({
      ...scored,
      question: 1,
      cluesRevealed: 0,
      verdicts: [],
      timer: { ...waitingTimer, startedAt: began + 20_000 },
      timerShown: true,
    });
    const log = [
      ...owlsRight,
      row(10, 'NEXT_QUESTION'),
      row(20, 'START_TIMER'),
    ];

    expect(
      takeAction({ ...session, state: moved, log }, { type: 'UNDO' }, 0),
    ).toEqual({
      round: 0,
      question: 1,
      cluesRevealed: 0,
      connectionRevealed: false,
      teams: [
        { id: 't-owls', name: 'Owls', score: 0 },
        { id: 't-larks', name: 'Larks', score: 0 },
      ],
      verdicts: [],
      decisions: [],
      timer: { ...waitingTimer, startedAt: began + 20_000 },
      timerShown: true,
    });
  });

  it('takes one after an undo, in the state that led to', () => {
    const undone = takeAction(session, { type: 'UNDO' }, began + 10_000);

    const state = takeAction(
      {
        ...session,
        state: storeState(undone),
        log: [...owlsRight, row(10, 'UNDO')],
      },
      { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: true },
      began + 15_000,
    );

    expect(state.teams.map((team) => team.score)).toEqual([0, 5]);
    expect(state.verdicts).toEqual([
      { teamId: 't-larks', correct: true, points: 5 },
    ]);
  });

  it('refuses one that cannot be taken, undo included', () => {
    expect(() => takeAction(session, { type: 'TIME_UP' }, began)).toThrow(
      new InvalidActionError("The timer isn't running."),
    );
    const undone = {
      ...session,
      state: storeState(takeAction(session, { type: 'UNDO' }, began)),
      log: [...owlsRight, row(10, 'UNDO')],
    };
    expect(() => takeAction(undone, { type: 'UNDO' }, began)).toThrow(
      new InvalidActionError('There is no scoring decision to undo.'),
    );
  });

  it('plays on from a state saved by an older version, undo included', () => {
    const older = { ...session, state: scoredBeforeUndo };

    expect(takeAction(older, { type: 'REVEAL_CLUE' }, began)).toEqual({
      ...scored,
      cluesRevealed: 2,
    });
    expect(takeAction(older, { type: 'UNDO' }, began).teams[0]!.score).toBe(0);
  });

  it('finds nothing to undo in a session from before teams', () => {
    const beforeTeams = {
      ...session,
      state: { ...scoredBeforeUndo, teams: [], verdicts: [] },
      log: [row(0, 'REVEAL_EXPLANATION'), row(1, 'REVEAL_CLUE')],
    };

    expect(() => takeAction(beforeTeams, { type: 'UNDO' }, began)).toThrow(
      new InvalidActionError('There is no scoring decision to undo.'),
    );
  });
});
