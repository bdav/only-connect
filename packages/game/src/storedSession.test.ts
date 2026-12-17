import { describe, expect, it } from 'vitest';
import {
  readState,
  storeState,
  takeAction,
  type StoredAction,
} from './storedSession.js';
import { InvalidActionError, hostActionSchema } from './hostActions.js';
import { type PlayState } from './roundPlay.js';
import {
  currentPlay,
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
const row = (seconds: number, type: string, payload: object = {}) => ({
  type,
  payload,
  createdAt: new Date(began + seconds * 1000),
});

/** Those rows in order, so in sequence. */
const inLog = (...rows: Omit<StoredAction, 'sequence'>[]): StoredAction[] =>
  rows.map((logged, index) => ({ ...logged, sequence: index + 1 }));

/** One right answer for the Owls on the first clue: 5 points. */
const owlsRight = inLog(
  row(0, 'REVEAL_CLUE'),
  row(5, 'JUDGE_ANSWER', { teamId: 't-owls', correct: true }),
);

/**
 * The state that log leads to, as it was saved once teams were scored, with
 * Connections' play beside the rest, as it was up to version 1.
 */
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
  sequence: 2,
};

const waitingTimer = {
  durationMs: 40_000,
  remainingMs: 40_000,
  startedAt: null,
};

/** A question's play as it opens, with what's since come out. */
const played = (
  since: Partial<PlayState<'CONNECTIONS'>> = {},
): PlayState<'CONNECTIONS'> => ({
  roundType: 'CONNECTIONS',
  cluesRevealed: 0,
  connectionRevealed: false,
  verdicts: [],
  ...since,
});

const unopened = { play: played(), left: null };
const owlsVerdict = { teamId: 't-owls', correct: true, points: 5 };

/** The same state as it's held now. */
const scored: SessionState = {
  round: 0,
  question: 0,
  progress: [
    [
      {
        play: played({ cluesRevealed: 1, verdicts: [owlsVerdict] }),
        left: null,
      },
      unopened,
    ],
  ],
  teams: [
    { id: 't-owls', name: 'Owls', score: 5 },
    { id: 't-larks', name: 'Larks', score: 0 },
  ],
  decisions: [owlsDecision],
  timer: waitingTimer,
  timerShown: false,
  result: null,
};

describe('reading a state saved by an older version', () => {
  it('gives one from before the timer a fresh one, its score and decisions kept', () => {
    const state = { ...scoredBeforeUndo, decisions: [owlsDecision] };

    expect(readState({ snapshot, settings, state, log: owlsRight })).toEqual(
      scored,
    );
  });

  it("replays one from before each round type had its own play into that round type's", () => {
    const state = {
      ...scoredBeforeUndo,
      decisions: [owlsDecision],
      timer: { ...waitingTimer, startedAt: began + 9_000 },
      timerShown: true,
      version: 1,
    };
    const log = inLog(...owlsRight, row(9, 'START_TIMER'));

    expect(readState({ snapshot, settings, state, log })).toEqual({
      ...scored,
      timer: { ...waitingTimer, startedAt: began + 9_000 },
      timerShown: true,
    });
  });

  it("replays one that kept only the current question's play, with every question as it was left", () => {
    // As it was saved at version 2
    const state = {
      round: 0,
      question: 1,
      play: played({ cluesRevealed: 2 }),
      teams: scored.teams,
      decisions: [owlsDecision],
      timer: waitingTimer,
      timerShown: false,
      version: 2,
    };
    const log = inLog(
      ...owlsRight,
      row(10, 'REVEAL_CONNECTION'),
      row(11, 'NEXT_QUESTION'),
      row(12, 'REVEAL_CLUE'),
      row(13, 'REVEAL_CLUE'),
    );

    expect(readState({ snapshot, settings, state, log })).toEqual({
      ...scored,
      question: 1,
      progress: [
        [
          {
            play: played({
              cluesRevealed: 1,
              connectionRevealed: true,
              verdicts: [owlsVerdict],
            }),
            left: 'COMPLETED',
          },
          { play: played({ cluesRevealed: 2 }), left: null },
        ],
      ],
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
    ).toEqual(scored);
  });

  it('names the decisions of one from before undo did, each undo having voided the latest', () => {
    // As it was saved at version 3, its decisions with no sequence
    const unnamed = { ...owlsDecision, sequence: undefined };
    const state = { ...scored, decisions: [unnamed], version: 3 };
    const log = inLog(
      ...owlsRight,
      row(6, 'AWARD_POINTS', { teamId: 't-larks', points: 3 }),
      row(7, 'UNDO'),
    );

    expect(readState({ snapshot, settings, state, log })).toEqual(scored);
  });

  describe('from before teams, its log holding an action since dropped', () => {
    const log = inLog(
      row(0, 'REVEAL_EXPLANATION'),
      row(1, 'NEXT_QUESTION'),
      row(2, 'REVEAL_CLUE'),
      row(3, 'REVEAL_CLUE'),
    );
    const older = {
      round: 0,
      question: 1,
      cluesRevealed: 2,
      connectionRevealed: true,
      teams: [],
      verdicts: [],
    };
    const current: SessionState = {
      round: 0,
      question: 1,
      progress: [
        [
          // Left behind, though only where play was then was kept
          { play: played(), left: 'COMPLETED' },
          {
            play: played({ cluesRevealed: 2, connectionRevealed: true }),
            left: null,
          },
        ],
      ],
      teams: [],
      decisions: [],
      timer: waitingTimer,
      timerShown: false,
      result: null,
    };

    it('keeps one where it was', () => {
      expect(readState({ snapshot, settings, state: older, log })).toEqual(
        current,
      );
    });

    it('keeps one played on since, its timer too', () => {
      const since = {
        decisions: [],
        timer: { ...waitingTimer, startedAt: began + 9_000 },
        timerShown: true,
      };

      expect(
        readState({
          snapshot,
          settings,
          state: { ...older, ...since, version: 1 },
          log: inLog(...log, row(9, 'START_TIMER')),
        }),
      ).toEqual({ ...current, ...since });
    });

    it("keeps one saved since its play was its round type's own", () => {
      const state = {
        round: 0,
        question: 1,
        play: played({ cluesRevealed: 2, connectionRevealed: true }),
        teams: [],
        decisions: [],
        timer: waitingTimer,
        timerShown: false,
        version: 2,
      };

      expect(readState({ snapshot, settings, state, log })).toEqual(current);
    });

    it("keeps one saved since every question's play was kept", () => {
      const state = { ...storeState(current), version: -1 };

      expect(readState({ snapshot, settings, state, log })).toEqual(current);
    });
  });
});

describe('a state saved by this version', () => {
  // Not what the log leads to, so a replay would show
  const state: SessionState = {
    ...scored,
    progress: [[{ play: played({ cluesRevealed: 3 }), left: null }, unopened]],
    decisions: [],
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
    ).toEqual(scored);
  });
});

describe('taking an action', () => {
  const undoOwls = { type: 'UNDO', decision: 2 } as const;
  const session = {
    snapshot,
    settings,
    state: storeState(scored),
    log: owlsRight,
  };

  it('gives the state it leads to, by the time it was taken', () => {
    expect(
      takeAction(session, { type: 'START_TIMER' }, began + 9_000, 3),
    ).toEqual({
      ...scored,
      timer: { ...waitingTimer, startedAt: began + 9_000 },
      timerShown: true,
    });
  });

  it('undoes the latest decision that counts in the log, however long ago', () => {
    const moved = storeState({
      ...scored,
      question: 1,
      progress: [[{ ...scored.progress[0]![0]!, left: 'COMPLETED' }, unopened]],
      timer: { ...waitingTimer, startedAt: began + 20_000 },
      timerShown: true,
    });
    const log = inLog(
      ...owlsRight,
      row(10, 'NEXT_QUESTION'),
      row(20, 'START_TIMER'),
    );

    expect(
      takeAction({ ...session, state: moved, log }, undoOwls, 0, 5),
    ).toEqual({
      round: 0,
      question: 1,
      progress: [
        [{ play: played({ cluesRevealed: 1 }), left: 'COMPLETED' }, unopened],
      ],
      teams: [
        { id: 't-owls', name: 'Owls', score: 0 },
        { id: 't-larks', name: 'Larks', score: 0 },
      ],
      decisions: [],
      timer: { ...waitingTimer, startedAt: began + 20_000 },
      timerShown: true,
      result: null,
    });
  });

  it('takes one after an undo, in the state that led to', () => {
    const undone = takeAction(session, undoOwls, began + 10_000, 3);

    const state = takeAction(
      {
        ...session,
        state: storeState(undone),
        log: inLog(...owlsRight, row(10, 'UNDO', { decision: 2 })),
      },
      { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: true },
      began + 15_000,
      4,
    );

    expect(state.teams.map((team) => team.score)).toEqual([0, 5]);
    expect(currentPlay(state)).toMatchObject({
      verdicts: [{ teamId: 't-larks', correct: true, points: 5 }],
    });
    // Which the next undo is to name it by
    expect(state.decisions).toMatchObject([{ sequence: 4 }]);
  });

  it('refuses one that cannot be taken, undo included', () => {
    expect(() => takeAction(session, { type: 'TIME_UP' }, began, 3)).toThrow(
      new InvalidActionError("The timer isn't running."),
    );
    const undone = {
      ...session,
      state: storeState(takeAction(session, undoOwls, began, 3)),
      log: inLog(...owlsRight, row(10, 'UNDO', { decision: 2 })),
    };
    expect(() => takeAction(undone, undoOwls, began, 4)).toThrow(
      new InvalidActionError('There is no scoring decision to undo.'),
    );
  });

  it('refuses everything once finished, undo with a decision left included', () => {
    const finished = {
      ...session,
      state: storeState(takeAction(session, { type: 'FINISH' }, began, 3)),
      log: inLog(...owlsRight, row(10, 'FINISH')),
    };

    for (const action of [undoOwls, { type: 'REVEAL_CLUE' }] as const) {
      expect(() => takeAction(finished, action, began, 4)).toThrow(
        new InvalidActionError('The session is finished.'),
      );
    }
  });

  it('plays on from a state saved by an older version, undo included', () => {
    const older = { ...session, state: scoredBeforeUndo };

    expect(takeAction(older, { type: 'REVEAL_CLUE' }, began, 3)).toEqual({
      ...scored,
      progress: [
        [
          {
            play: played({ cluesRevealed: 2, verdicts: [owlsVerdict] }),
            left: null,
          },
          unopened,
        ],
      ],
    });
    expect(takeAction(older, undoOwls, began, 3).teams[0]!.score).toBe(0);
  });

  it('finds nothing to undo in a session from before teams', () => {
    const beforeTeams = {
      ...session,
      state: { ...scoredBeforeUndo, teams: [], verdicts: [] },
      log: inLog(row(0, 'REVEAL_EXPLANATION'), row(1, 'REVEAL_CLUE')),
    };

    expect(() => takeAction(beforeTeams, undoOwls, began, 3)).toThrow(
      new InvalidActionError('There is no scoring decision to undo.'),
    );
  });
});

describe('pausing after an interruption', () => {
  const pause = { type: 'PAUSE_AFTER_INTERRUPTION' } as const;
  // The timer started 9 s in, and the clue revealed 15 s in was the last save
  const log = inLog(
    ...owlsRight,
    row(9, 'START_TIMER'),
    row(15, 'REVEAL_CLUE'),
  );
  const running: SessionState = {
    ...scored,
    progress: [
      [
        {
          play: played({ cluesRevealed: 2, verdicts: [owlsVerdict] }),
          left: null,
        },
        unopened,
      ],
    ],
    timer: { ...waitingTimer, startedAt: began + 9_000 },
    timerShown: true,
  };
  const session = { snapshot, settings, state: storeState(running), log };

  it('stops the timer at what it had left at the last save, however long ago', () => {
    expect(takeAction(session, pause, began + 90_000, 5)).toEqual({
      ...running,
      timer: { ...waitingTimer, remainingMs: 34_000, startedAt: null },
    });
  });

  it('gives the same when its log is replayed, an undo since included', () => {
    const paused = takeAction(session, pause, began + 90_000, 5);
    const replayed = {
      ...session,
      // Saved by another version, so its log is replayed
      state: { ...storeState(paused), version: -1 },
      log: inLog(...log, row(90, 'PAUSE_AFTER_INTERRUPTION')),
    };

    expect(readState(replayed)).toEqual(paused);
    // The undo isn't the last save before the pause, so changes nothing of it
    const undone = takeAction(
      replayed,
      { type: 'UNDO', decision: 2 },
      began + 95_000,
      6,
    );
    expect(undone.timer).toEqual(paused.timer);
    expect(
      readState({
        ...replayed,
        log: inLog(...replayed.log, row(95, 'UNDO', { decision: 2 })),
      }),
    ).toEqual(undone);
  });

  it('is refused while the timer is stopped, as once paused already', () => {
    const paused = {
      ...session,
      state: storeState(takeAction(session, pause, began + 90_000, 5)),
      log: inLog(...log, row(90, 'PAUSE_AFTER_INTERRUPTION')),
    };

    expect(() => takeAction(paused, pause, began + 91_000, 6)).toThrow(
      new InvalidActionError("The timer isn't running."),
    );
  });

  it('is refused once the session is finished', () => {
    const finished = {
      ...session,
      state: storeState(takeAction(session, { type: 'FINISH' }, began, 5)),
      log: inLog(...log, row(20, 'FINISH')),
    };

    expect(() => takeAction(finished, pause, began + 90_000, 6)).toThrow(
      new InvalidActionError('The session is finished.'),
    );
  });

  it("is refused if the time was up by the last save, as time's up is due", () => {
    // Revealed 45 s in, after the countdown's end but before time's up
    const ranOut = {
      ...session,
      log: inLog(...owlsRight, row(9, 'START_TIMER'), row(50, 'REVEAL_CLUE')),
    };

    expect(() => takeAction(ranOut, pause, began + 90_000, 5)).toThrow(
      new InvalidActionError('The time is up.'),
    );
  });

  it('can never be sent by the host', () => {
    expect(hostActionSchema.safeParse(pause).success).toBe(false);
  });
});
