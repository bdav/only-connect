import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { type Prisma, type PrismaClient } from '@prisma/client';
import {
  CUSTOM_DEFAULT_SETTINGS,
  SCREENS_VERSION,
  currentPlay,
  makeAudienceIdentifier,
  reduce,
  type HostAction,
  type PlayState,
  type SessionState,
} from 'game';
import {
  RACE_TIMEOUT_MS,
  createTestPrisma,
  readWhileWriting,
} from '../test-helpers.js';
import { type SignedInUser } from '../context.js';
import { appRouter } from './index.js';

// The real generator, which a test can make draw given identifiers: a frog's
// or a toad's, which it never draws itself, so no other session has them
vi.mock('game', async (importOriginal) => {
  const game = await importOriginal<typeof import('game')>();
  return {
    ...game,
    makeAudienceIdentifier: vi.fn(game.makeAudienceIdentifier),
  };
});

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

// Ends every subscription a test opened, as a screen closing would
let screensOpen = new AbortController();

afterEach(() => {
  screensOpen.abort();
  screensOpen = new AbortController();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** Sets the server's clock, which then stands still. */
function serverClockAt(time: string | number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(time);
  return Date.now();
}

type Router = ReturnType<typeof appRouter.createCaller>;
type ActInput = Parameters<Router['sessions']['act']>[0];

/** The API as a user calls it, each action with a key of its own by default. */
function callerFor(user: SignedInUser | null) {
  const { questions, games, sessions } = appRouter.createCaller(
    { prisma, user, authSessionToken: null },
    { signal: screensOpen.signal },
  );
  const {
    start,
    get,
    list,
    act,
    reopen,
    newAudienceIdentifier,
    updates,
    watch,
  } = sessions;
  return {
    questions,
    games,
    sessions: {
      start,
      get,
      list,
      reopen,
      newAudienceIdentifier,
      updates,
      watch,
      act: (input: Omit<ActInput, 'key'> & { key?: string }) =>
        act({ key: crypto.randomUUID(), ...input }),
    },
  };
}

/** A subscription's updates, taken one at a time. */
async function following<T>(subscription: Promise<AsyncIterable<T>>) {
  const updates = (await subscription)[Symbol.asyncIterator]();
  return async () => {
    const update = await updates.next();
    if (update.done) throw new Error('The subscription ended.');
    return update.value;
  };
}

/** An identifier as a guest might type it: "Frosty Toucan". */
const typedOnATv = (identifier: string) =>
  identifier
    .split('-')
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');

let emails = 0;
async function makeAuthor(email = `sessions${++emails}@example.com`) {
  const user = await prisma.user.create({
    data: { email, passwordHash: 'unused' },
  });
  return { id: user.id, email: user.email };
}

const text = (value: string) => ({ kind: 'text' as const, text: value });

const planets = {
  clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
  connection: 'Rocky planets',
  explanation: 'The four inner planets',
};

/** A Connections question in the author's bank, with the content given. */
async function makeQuestion(
  author: SignedInUser,
  content: typeof planets = planets,
) {
  const caller = callerFor(author).questions;
  const question = await caller.create({ roundType: 'CONNECTIONS' });
  await caller.save({ id: question.id, difficulty: null, content });
  return question;
}

/** A game of the given rounds of questions, by id. */
async function makeGame(author: SignedInUser, rounds: string[][]) {
  const { id } = await callerFor(author).games.create();
  await callerFor(author).games.save({
    id,
    name: 'Friday night',
    rounds: rounds.map((questionIds) => ({
      type: 'CONNECTIONS',
      questionIds,
    })),
  });
  return id;
}

const revealClue = { type: 'REVEAL_CLUE' } as const;

/** A state on a game's only question, with what's out of it. */
const outSoFar = (play: Partial<PlayState<'CONNECTIONS'>>) => ({
  progress: [[{ play }]],
});

/** Two teams competing, as the host names them at the start. */
const twoTeams = {
  competition: 'COMPETITIVE' as const,
  teamNames: ['Owls', 'Larks'],
};

describe('playing a session', () => {
  it('reveals clues one at a time, then the connection, then moves on', async () => {
    const author = await makeAuthor();
    const first = await makeQuestion(author);
    const second = await makeQuestion(author);
    const gameId = await makeGame(author, [[first.id, second.id]]);
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({ gameId, ...twoTeams });
    const take = async (action: HostAction) =>
      (await sessions.act({ id, action })).state;
    expect(currentPlay(await take(revealClue))).toMatchObject({
      cluesRevealed: 1,
    });
    await take(revealClue);
    const shown = await take({ type: 'REVEAL_CONNECTION' });
    expect(shown).toMatchObject({ round: 0, question: 0 });
    expect(currentPlay(shown)).toMatchObject({
      cluesRevealed: 2,
      connectionRevealed: true,
    });
    const moved = await take({ type: 'NEXT_QUESTION' });
    expect(moved).toMatchObject({ round: 0, question: 1 });
    expect(currentPlay(moved)).toMatchObject({ cluesRevealed: 0 });
  });

  it('shows the same state when the presenter reloads', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({ gameId, ...twoTeams });

    const { state: played } = await sessions.act({ id, action: revealClue });

    const session = await sessions.get({ id });
    expect(session.state).toEqual(played);
    expect(session.gameName).toBe('Friday night');
    expect(session.snapshot.rounds[0]!.questions[0]).toMatchObject({
      id: question.id,
      codename: question.codename,
      content: planets,
    });
  });

  it('keeps each action in its log, in order', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({ gameId, ...twoTeams });

    await sessions.act({ id, action: revealClue });
    await sessions.act({ id, action: { type: 'REVEAL_CONNECTION' } });

    // The log has no reader until statistics, so it's read from the database
    expect(
      await prisma.sessionAction.findMany({
        where: { sessionId: id },
        orderBy: { sequence: 'asc' },
        select: { sequence: true, type: true },
      }),
    ).toEqual([
      { sequence: 1, type: 'REVEAL_CLUE' },
      { sequence: 2, type: 'REVEAL_CONNECTION' },
    ]);
  });

  it('takes the Custom settings from its game', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const { id } = await callerFor(author).sessions.start({
      gameId: await makeGame(author, [[question.id]]),
      competition: CUSTOM_DEFAULT_SETTINGS.competition,
      teamNames: ['Everyone'],
    });

    expect(
      await prisma.gameSession.findUnique({
        where: { id },
        select: { ruleset: true, settings: true },
      }),
    ).toEqual({ ruleset: 'CUSTOM', settings: CUSTOM_DEFAULT_SETTINGS });
  });
});

describe('a Sequences round', () => {
  const sunward = {
    clues: [text('Mercury'), text('Venus'), text('Earth')],
    fourthItem: text('Mars'),
    rule: 'Planets in order from the Sun',
    explanation: 'Accept the Red Planet',
  };

  it('is taken into the Snapshot after a Connections round, and played to its answer', async () => {
    const author = await makeAuthor();
    const connections = await makeQuestion(author);
    const questions = callerFor(author).questions;
    const sequence = await questions.create({ roundType: 'SEQUENCES' });
    await questions.save({
      id: sequence.id,
      difficulty: null,
      content: sunward,
    });
    const { id: gameId } = await callerFor(author).games.create();
    await callerFor(author).games.save({
      id: gameId,
      name: 'Friday night',
      rounds: [
        { type: 'CONNECTIONS', questionIds: [connections.id] },
        { type: 'SEQUENCES', questionIds: [sequence.id] },
      ],
    });
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({ gameId, ...twoTeams });

    const { snapshot, state: started } = await sessions.get({ id });
    expect(snapshot.rounds.map(({ type }) => type)).toEqual([
      'CONNECTIONS',
      'SEQUENCES',
    ]);
    expect(snapshot.rounds[1]!.questions[0]).toMatchObject({
      id: sequence.id,
      roundType: 'SEQUENCES',
      content: sunward,
    });
    const take = async (action: HostAction) =>
      (await sessions.act({ id, action })).state;
    await take({ type: 'NEXT_QUESTION' });
    await take(revealClue);
    await take(revealClue);
    await take({
      type: 'JUDGE_ANSWER',
      teamId: started.teams[0]!.id,
      correct: true,
    });
    const answered = await take({ type: 'REVEAL_ANSWER' });

    expect(answered).toMatchObject({ round: 1, question: 0 });
    expect(currentPlay(answered)).toMatchObject({
      roundType: 'SEQUENCES',
      cluesRevealed: 2,
      answerRevealed: true,
    });
    expect(answered.teams.map(({ score }) => score)).toEqual([3, 0]);
  });
});

describe('a Missing Vowels round', () => {
  const planets = {
    category: 'Planets',
    phrases: [
      { text: 'Mercury', puzzle: 'MRC RY' },
      { text: 'Venus', puzzle: 'VN S' },
    ],
    explanation: '',
  };

  it('is taken into the Snapshot, and its categories played puzzle by puzzle', async () => {
    const author = await makeAuthor();
    const questions = callerFor(author).questions;
    const category = await questions.create({ roundType: 'MISSING_VOWELS' });
    await questions.save({
      id: category.id,
      difficulty: null,
      content: planets,
    });
    const { id: gameId } = await callerFor(author).games.create();
    await callerFor(author).games.save({
      id: gameId,
      name: 'Friday night',
      rounds: [{ type: 'MISSING_VOWELS', questionIds: [category.id] }],
    });
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({ gameId, ...twoTeams });

    const { snapshot, state: started } = await sessions.get({ id });
    expect(snapshot.rounds).toEqual([
      {
        type: 'MISSING_VOWELS',
        questions: [
          expect.objectContaining({
            id: category.id,
            roundType: 'MISSING_VOWELS',
            content: planets,
          }),
        ],
      },
    ]);
    expect(started.timer.durationMs).toBe(120_000);
    const take = async (action: HostAction) =>
      (await sessions.act({ id, action })).state;
    await take({ type: 'NEXT_PHRASE' });
    await take({
      type: 'JUDGE_ANSWER',
      teamId: started.teams[1]!.id,
      correct: true,
    });
    await take({ type: 'REVEAL_PHRASE' });
    const second = await take({ type: 'NEXT_PHRASE' });

    expect(currentPlay(second)).toEqual({
      roundType: 'MISSING_VOWELS',
      puzzlesShown: 2,
      phraseRevealed: false,
      verdicts: [],
    });
    expect(second.teams.map(({ score }) => score)).toEqual([0, 1]);
  });
});

describe('a Connecting Wall round', () => {
  const group = (connection: string, ...clues: string[]) => ({
    clues: clues.map((text) => ({ kind: 'text' as const, text })),
    connection,
    explanation: '',
  });
  const content = {
    groups: [
      group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
      group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
      group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
      group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
    ],
  };

  it('is taken into the Snapshot shuffled, and played on that shuffle', async () => {
    const author = await makeAuthor();
    const questions = callerFor(author).questions;
    const wall = await questions.create({ roundType: 'WALL' });
    await questions.save({ id: wall.id, difficulty: null, content });
    const { id: gameId } = await callerFor(author).games.create();
    await callerFor(author).games.save({
      id: gameId,
      name: 'Friday night',
      rounds: [{ type: 'WALL', questionIds: [wall.id] }],
    });
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({ gameId, ...twoTeams });

    const { snapshot, state: started } = await sessions.get({ id });
    const [taken] = snapshot.rounds[0]!.questions;
    expect(taken).toMatchObject({ id: wall.id, roundType: 'WALL', content });
    const layout = (taken as { layout: { group: number; clue: number }[] })
      .layout;
    // Every tile once, in an order drawn as it started
    expect(layout.map(({ group, clue }) => `${group}-${clue}`).sort()).toEqual(
      content.groups
        .flatMap((_, group) => [0, 1, 2, 3].map((clue) => `${group}-${clue}`))
        .sort(),
    );
    expect(started.timer.durationMs).toBe(150_000);

    const take = async (action: HostAction) =>
      (await sessions.act({ id, action })).state;
    const larks = started.teams[1]!.id;
    await take({ type: 'CHOOSE_WALL_TEAM', teamId: larks });
    await take({ type: 'SHOW_WALL' });
    let state = started;
    for (const [tile, { group }] of layout.entries()) {
      if (group === 2) state = await take({ type: 'SELECT_TILE', tile });
    }

    expect(currentPlay(state)).toMatchObject({ found: [2], selected: [] });
    expect(state.teams.map(({ score }) => score)).toEqual([0, 1]);
  });
});

describe("a session's teams", () => {
  it('starts with the teams the host named, in order, on 0, and the competition chosen', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({
      gameId: await makeGame(author, [[question.id]]),
      competition: 'COMPETITIVE',
      teamNames: [' Owls ', 'Larks'],
    });

    const session = await sessions.get({ id });
    expect(session.settings).toEqual({
      ...CUSTOM_DEFAULT_SETTINGS,
      competition: 'COMPETITIVE',
    });
    expect(session.state.teams).toEqual([
      { id: expect.any(String), name: 'Owls', score: 0 },
      { id: expect.any(String), name: 'Larks', score: 0 },
    ]);
    // Players join them in milestone 8, so they're kept as rows too
    expect(
      await prisma.sessionTeam.findMany({
        where: { sessionId: id },
        orderBy: { position: 'asc' },
        select: { id: true, name: true, position: true },
      }),
    ).toEqual(
      session.state.teams.map((team, position) => ({
        id: team.id,
        name: team.name,
        position,
      })),
    );
  });

  it('plays cooperatively with one team', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({
      gameId: await makeGame(author, [[question.id]]),
      competition: 'COOPERATIVE',
      teamNames: ['Everyone'],
    });

    const session = await sessions.get({ id });
    expect(session.settings.competition).toBe('COOPERATIVE');
    expect(session.state.teams.map((team) => team.name)).toEqual(['Everyone']);
  });

  it('refuses the wrong number of teams, a blank name, or the same name twice', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const sessions = callerFor(author).sessions;
    const badRequest = expect.objectContaining({ code: 'BAD_REQUEST' });

    for (const teams of [
      { competition: 'COOPERATIVE', teamNames: ['Owls', 'Larks'] },
      { competition: 'COMPETITIVE', teamNames: ['Owls'] },
      { competition: 'COMPETITIVE', teamNames: ['Owls', 'Larks', 'Wrens'] },
      { competition: 'COOPERATIVE', teamNames: [] },
      { competition: 'COMPETITIVE', teamNames: ['Owls', '  '] },
      { competition: 'COMPETITIVE', teamNames: ['Owls', 'owls '] },
      { competition: 'COMPETITIVE', teamNames: ['Owls', 'L'.repeat(41)] },
    ] as const) {
      await expect(
        sessions.start({ gameId, ...teams, teamNames: [...teams.teamNames] }),
      ).rejects.toThrow(badRequest);
    }
    expect(await prisma.gameSession.count({ where: { gameId } })).toBe(0);
  });
});

describe('scoring', () => {
  it('scores a right answer after 2 clues 3 points, and a wrong one nothing', async () => {
    const { id, sessions } = await startedSession();
    const [owls, larks] = (await sessions.get({ id })).state.teams;

    await sessions.act({ id, action: revealClue });
    await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: false },
    });
    await sessions.act({ id, action: revealClue });
    const { state } = await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: larks!.id, correct: true },
    });

    expect(state.teams.map((team) => [team.name, team.score])).toEqual([
      ['Owls', 0],
      ['Larks', 3],
    ]);
    expect((await sessions.get({ id })).state).toEqual(state);
  });

  it('awards points by hand', async () => {
    const { id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;

    const { state } = await sessions.act({
      id,
      action: { type: 'AWARD_POINTS', teamId: owls!.id, points: 2 },
    });

    expect(state.teams[0]!.score).toBe(2);
  });

  it("refuses a team that isn't in the session, as another session's", async () => {
    const { id, sessions } = await startedSession();
    const other = await startedSession();
    const [theirs] = (await other.sessions.get({ id: other.id })).state.teams;
    await sessions.act({ id, action: revealClue });

    await expect(
      sessions.act({
        id,
        action: { type: 'JUDGE_ANSWER', teamId: theirs!.id, correct: true },
      }),
    ).rejects.toThrow(
      expect.objectContaining({
        code: 'BAD_REQUEST',
        message: 'No such team in this session.',
      }),
    );
  });

  it('shows the scores on both screens as they change', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const [, larks] = (await sessions.get({ id })).state.teams;
    const nextUpdate = await following(sessions.updates({ id }));
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    await nextUpdate();
    expect((await nextView()).scoreboard).toEqual([
      { name: 'Owls', score: 0 },
      { name: 'Larks', score: 0 },
    ]);

    for (let clue = 1; clue <= 2; clue++) {
      await sessions.act({ id, action: revealClue });
      await nextUpdate();
      await nextView();
    }
    await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: larks!.id, correct: true },
    });

    const update = await nextUpdate();
    expect(update.state?.teams.map((team) => team.score)).toEqual([0, 3]);
    expect((await nextView()).scoreboard).toEqual([
      { name: 'Owls', score: 0 },
      { name: 'Larks', score: 3 },
    ]);
  });
});

describe('undoing and correcting', () => {
  it('logs both, saving and publishing the log replayed without what was voided', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const { settings, snapshot, state: begun } = await sessions.get({ id });
    const [owls, larks] = begun.teams;
    const nextUpdate = await following(sessions.updates({ id }));
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    await nextUpdate();
    await nextView();

    const log: HostAction[] = [
      revealClue,
      { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true },
      revealClue,
      { type: 'CORRECT_SCORE', teamId: larks!.id, points: -2 },
      { type: 'UNDO', decision: 4 },
      { type: 'UNDO', decision: 2 },
      { type: 'JUDGE_ANSWER', teamId: larks!.id, correct: true },
      { type: 'CORRECT_SCORE', teamId: owls!.id, points: 4 },
    ];
    const scores: number[][] = [];
    for (const [index, action] of log.entries()) {
      const { state } = await sessions.act({ id, action });

      scores.push(state.teams.map((team) => team.score));
      expect(state).toEqual(
        reduce(
          snapshot,
          settings,
          begun.teams,
          log.slice(0, index + 1).map((action, earlier) => ({
            action,
            at: 0,
            sequence: earlier + 1,
          })),
        ),
      );
      expect((await sessions.get({ id })).state).toEqual(state);
      expect((await nextUpdate()).state).toEqual(state);
      expect((await nextView()).scoreboard.map((team) => team.score)).toEqual(
        scores.at(-1),
      );
    }
    expect(scores).toEqual([
      [0, 0],
      [5, 0],
      [5, 0],
      [5, -2],
      [5, 0],
      [0, 0],
      [0, 3],
      [4, 3],
    ]);
    // Nothing leaves the log: undo only adds to it
    expect(
      await prisma.sessionAction.findMany({
        where: { sessionId: id },
        orderBy: { sequence: 'asc' },
        select: { type: true, payload: true },
      }),
    ).toEqual(log.map(({ type, ...payload }) => ({ type, payload })));
  });

  it('refuses to undo with nothing left to void, leaving the log as it was', async () => {
    const { id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({
      id,
      action: { type: 'AWARD_POINTS', teamId: owls!.id, points: 1 },
    });
    const undo = { type: 'UNDO', decision: 1 } as const;
    await sessions.act({ id, action: undo });

    await expect(sessions.act({ id, action: undo })).rejects.toThrow(
      expect.objectContaining({
        code: 'BAD_REQUEST',
        message: 'There is no scoring decision to undo.',
      }),
    );
    expect(await prisma.sessionAction.count({ where: { sessionId: id } })).toBe(
      2,
    );
  });

  it('voids one decision for two undos sent at once, refusing the second', async () => {
    const { id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    for (const points of [1, 2, 4]) {
      await sessions.act({
        id,
        action: { type: 'AWARD_POINTS', teamId: owls!.id, points },
      });
    }
    const undo = { type: 'UNDO', decision: 3 } as const;

    const results = await Promise.allSettled([
      sessions.act({ id, action: undo }),
      sessions.act({ id, action: undo }),
    ]);

    const refused = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    );
    expect(refused).toEqual([
      expect.objectContaining({
        code: 'BAD_REQUEST',
        message:
          'The latest scoring decision has changed. Check it, then undo again.',
      }),
    ]);
    expect((await sessions.get({ id })).state.teams[0]!.score).toBe(3);
  });
});

describe('the question timer', () => {
  it('counts from the time the server took each action, which it logs', async () => {
    const { id, sessions } = await startedSession();
    const { settings, snapshot, state: begun } = await sessions.get({ id });
    const [owls] = begun.teams;
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    const act = async (seconds: number, action: HostAction) => {
      vi.setSystemTime(began + seconds * 1000);
      return (await sessions.act({ id, action })).state;
    };

    expect((await act(0, { type: 'START_TIMER' })).timer).toEqual({
      durationMs: 40_000,
      remainingMs: 40_000,
      startedAt: began,
    });
    await act(5, revealClue);
    await act(6, { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true });
    expect((await act(12.345, { type: 'PAUSE_TIMER' })).timer).toEqual({
      durationMs: 40_000,
      remainingMs: 27_655,
      startedAt: null,
    });
    await act(20, { type: 'START_TIMER' });
    await act(30, { type: 'SET_TIMER', remainingMs: 10_000 });
    // Replays the whole log, so its times must be the ones first used
    const undone = await act(35, { type: 'UNDO', decision: 3 });
    expect(undone.timer).toEqual({
      durationMs: 40_000,
      remainingMs: 10_000,
      startedAt: began + 30_000,
    });
    const ranOut = await act(40.25, { type: 'TIME_UP' });
    expect(ranOut.timer).toMatchObject({ remainingMs: 0, startedAt: null });
    expect((await sessions.get({ id })).state).toEqual(ranOut);

    const log = await prisma.sessionAction.findMany({
      where: { sessionId: id },
      orderBy: { sequence: 'asc' },
    });
    expect(
      log.map(({ type, createdAt }) => [type, createdAt.getTime() - began]),
    ).toEqual([
      ['START_TIMER', 0],
      ['REVEAL_CLUE', 5_000],
      ['JUDGE_ANSWER', 6_000],
      ['PAUSE_TIMER', 12_345],
      ['START_TIMER', 20_000],
      ['SET_TIMER', 30_000],
      ['UNDO', 35_000],
      ['TIME_UP', 40_250],
    ]);
    expect(
      reduce(
        snapshot,
        settings,
        begun.teams,
        log.map(({ sequence, type, payload, createdAt }) => ({
          action: { type, ...(payload as object) } as HostAction,
          at: createdAt.getTime(),
          sequence,
        })),
      ),
    ).toEqual(ranOut);
  });

  it("refuses time's up before the countdown's end by its own clock", async () => {
    const { id, sessions } = await startedSession();
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    await sessions.act({ id, action: { type: 'START_TIMER' } });

    vi.setSystemTime(began + 39_999);
    await expect(
      sessions.act({ id, action: { type: 'TIME_UP' } }),
    ).rejects.toThrow(
      expect.objectContaining({
        code: 'BAD_REQUEST',
        message: "The time isn't up yet.",
      }),
    );

    expect((await sessions.get({ id })).state.timer.startedAt).toBe(began);
    expect(await prisma.sessionAction.count({ where: { sessionId: id } })).toBe(
      1,
    );
  });

  it("sends both screens the timer, and the server's time to count it down by", async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    const nextUpdate = await following(sessions.updates({ id }));
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    expect((await nextUpdate()).serverTime).toBe(began);
    expect(await nextView()).toMatchObject({ timer: null, serverTime: began });

    vi.setSystemTime(began + 2_000);
    await sessions.act({ id, action: { type: 'START_TIMER' } });

    const timer = {
      durationMs: 40_000,
      remainingMs: 40_000,
      startedAt: began + 2_000,
    };
    expect(await nextUpdate()).toMatchObject({
      state: { timer },
      serverTime: began + 2_000,
    });
    expect(await nextView()).toMatchObject({
      timer,
      serverTime: began + 2_000,
    });

    // A screen opened partway through gets the time then, not the start's
    vi.setSystemTime(began + 17_000);
    const opening = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    expect(await opening()).toMatchObject({
      timer,
      serverTime: began + 17_000,
    });
  });

  it('plays on in a session saved before it had a timer, on both screens', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({ id, action: revealClue });
    const { state } = await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true },
    });
    await forget(id, 'timer', 'timerShown');

    expect((await sessions.get({ id })).state).toEqual(state);
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    expect(await nextView()).toMatchObject({ timer: null, clueCount: 4 });
    expect(
      await sessions.act({ id, action: { type: 'START_TIMER' } }),
    ).toMatchObject({
      state: {
        ...outSoFar({ cluesRevealed: 1 }),
        timer: { remainingMs: 40_000, startedAt: expect.any(Number) },
        timerShown: true,
      },
    });
  });
});

/** A session's state as it's saved, its version included. */
async function savedState(id: string) {
  const { state } = await prisma.gameSession.findUniqueOrThrow({
    where: { id },
    select: { state: true },
  });
  return state as Prisma.JsonObject;
}

/**
 * Puts a saved state back as it was before it held the parts named, which
 * was before it carried a version.
 */
async function forget(id: string, ...parts: string[]) {
  const older = await savedState(id);
  for (const part of ['version', ...parts]) delete older[part];
  await prisma.gameSession.update({ where: { id }, data: { state: older } });
}

/** The progress of a state on a game's only question, with more clues out. */
const withClues = (state: SessionState, cluesRevealed: number) => ({
  progress: [[{ play: { ...currentPlay(state), cluesRevealed }, left: null }]],
});

describe('reopening the presenter', () => {
  /** The session's Action Log, each action's type, key and time since `began`. */
  async function logged(id: string, began: number) {
    const log = await prisma.sessionAction.findMany({
      where: { sessionId: id },
      orderBy: { sequence: 'asc' },
    });
    return log.map(({ type, key, createdAt }) => ({
      type,
      key,
      at: createdAt.getTime() - began,
    }));
  }

  it('pauses a running timer at what it had left at the last save, once, on both screens', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    await sessions.act({ id, action: { type: 'START_TIMER' } });
    vi.setSystemTime(began + 15_000);
    await sessions.act({ id, action: revealClue });
    const nextUpdate = await following(sessions.updates({ id }));
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    await nextUpdate();
    await nextView();

    // The presenter was closed, and opened again a minute later
    vi.setSystemTime(began + 75_000);
    expect(await sessions.reopen({ id })).toEqual({ paused: true });

    const timer = { durationMs: 40_000, remainingMs: 25_000, startedAt: null };
    expect(await nextUpdate()).toMatchObject({ state: { timer } });
    expect(await nextView()).toMatchObject({ timer });
    const { state } = await sessions.get({ id });
    expect(state.timer).toEqual(timer);
    expect(currentPlay(state)).toMatchObject({ cluesRevealed: 1 });
    // Opened twice, as by StrictMode or a reply that was lost
    expect(await sessions.reopen({ id })).toEqual({ paused: false });
    expect(await logged(id, began)).toEqual([
      { type: 'START_TIMER', key: expect.any(String), at: 0 },
      { type: 'REVEAL_CLUE', key: expect.any(String), at: 15_000 },
      { type: 'PAUSE_AFTER_INTERRUPTION', key: null, at: 75_000 },
    ]);

    vi.setSystemTime(began + 80_000);
    const resumed = await sessions.act({ id, action: { type: 'START_TIMER' } });
    expect(resumed.state.timer).toEqual({
      ...timer,
      startedAt: began + 80_000,
    });
  });

  it('appends nothing while the timer is stopped', async () => {
    const { id, sessions } = await startedSession();
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    await sessions.act({ id, action: { type: 'START_TIMER' } });
    await sessions.act({ id, action: { type: 'PAUSE_TIMER' } });

    expect(await sessions.reopen({ id })).toEqual({ paused: false });
    expect(await logged(id, began)).toMatchObject([
      { type: 'START_TIMER' },
      { type: 'PAUSE_TIMER' },
    ]);
  });

  it('appends nothing once the session is finished', async () => {
    const { id, sessions } = await startedSession();
    const began = serverClockAt('2026-12-16T20:00:00.000Z');
    await sessions.act({ id, action: { type: 'START_TIMER' } });
    await sessions.act({ id, action: { type: 'FINISH' } });

    expect(await sessions.reopen({ id })).toEqual({ paused: false });
    expect(await logged(id, began)).toMatchObject([
      { type: 'START_TIMER' },
      { type: 'FINISH' },
    ]);
  });

  it("can't be sent as one of the host's actions", async () => {
    const { id, sessions } = await startedSession();
    await sessions.act({ id, action: { type: 'START_TIMER' } });

    await expect(
      sessions.act({
        id,
        action: { type: 'PAUSE_AFTER_INTERRUPTION' } as unknown as HostAction,
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'BAD_REQUEST' }));
    expect((await sessions.get({ id })).state.timer.startedAt).not.toBeNull();
  });
});

describe('a session saved by an older version', () => {
  it('is replayed as it is read, and saved at the current version only by the next action', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const current = (await savedState(id)).version;
    expect(current).toEqual(expect.any(Number));
    const { state: revealed } = await sessions.act({ id, action: revealClue });
    // A version the engine has never had, holding what only a replay can fix
    const older = {
      ...(await savedState(id)),
      version: -1,
      ...withClues(revealed, 3),
    };
    await prisma.gameSession.update({ where: { id }, data: { state: older } });

    expect((await sessions.get({ id })).state).toEqual(revealed);
    const nextUpdate = await following(sessions.updates({ id }));
    expect((await nextUpdate()).state).toEqual(revealed);
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    expect(await nextView()).toMatchObject({ clues: [text('Mercury')] });
    expect(await savedState(id)).toEqual(older);

    const { state: next } = await sessions.act({ id, action: revealClue });

    expect(next).toEqual({ ...revealed, ...withClues(revealed, 2) });
    expect(await savedState(id)).toEqual({ ...next, version: current });
  });
});

describe('a session saved before its state listed scoring decisions', () => {
  it('lists them from its log, and undoes them', async () => {
    const { id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({ id, action: revealClue });
    const { state } = await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true },
    });
    await forget(id, 'decisions', 'timer', 'timerShown');

    expect((await sessions.get({ id })).state).toEqual(state);
    const nextUpdate = await following(sessions.updates({ id }));
    expect((await nextUpdate()).state).toEqual(state);
    // Whatever is done next, the earlier decision can still be undone
    expect(
      (await sessions.act({ id, action: revealClue })).state.decisions,
    ).toHaveLength(1);
    await forget(id, 'decisions', 'timer', 'timerShown');
    const undone = await sessions.act({
      id,
      action: { type: 'UNDO', decision: 2 },
    });
    expect(undone.state.teams[0]!.score).toBe(0);
  });

  it('still opens one from before teams, whose log may hold actions since dropped', async () => {
    const { id, sessions } = await startedSession();
    await prisma.gameSession.update({
      where: { id },
      data: {
        lastSequence: 1,
        state: {
          round: 0,
          question: 0,
          cluesRevealed: 0,
          connectionRevealed: false,
          teams: [],
          verdicts: [],
        },
      },
    });
    await prisma.sessionAction.create({
      data: { sessionId: id, sequence: 1, type: 'REVEAL_EXPLANATION' },
    });

    expect((await sessions.get({ id })).state.decisions).toEqual([]);
    expect(await sessions.act({ id, action: revealClue })).toMatchObject({
      state: { ...outSoFar({ cluesRevealed: 1 }), decisions: [] },
    });
  });
});

describe('finishing a session', () => {
  const finish = { type: 'FINISH' } as const;

  it('records the result and when, with the action that finished it', async () => {
    const { id, sessions, gameId } = await startedSession();
    expect(await sessions.list({ gameId })).toMatchObject([
      { id, status: 'UNFINISHED', finishedAt: null },
    ]);
    const at = serverClockAt('2026-12-16T22:00:00.000Z');

    const { state } = await sessions.act({ id, action: finish });

    expect(state.result).toBe('COMPLETED');
    expect(await sessions.list({ gameId })).toMatchObject([
      { id, status: 'COMPLETED', finishedAt: new Date(at) },
    ]);
    const { createdAt } = await prisma.sessionAction.findFirstOrThrow({
      where: { sessionId: id, type: 'FINISH' },
    });
    expect(createdAt).toEqual(new Date(at));
  });

  it('records one ended before every question was reached as ended early', async () => {
    const author = await makeAuthor();
    const questions = [await makeQuestion(author), await makeQuestion(author)];
    const gameId = await makeGame(author, [
      [questions[0]!.id],
      [questions[1]!.id],
    ]);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({ gameId, ...twoTeams });

    await sessions.act({ id, action: finish });

    expect(await sessions.list({ gameId })).toMatchObject([
      { id, status: 'ENDED_EARLY' },
    ]);
  });

  it('refuses anything more, undo included, leaving the result as it was', async () => {
    const { id, sessions, gameId } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({
      id,
      action: { type: 'AWARD_POINTS', teamId: owls!.id, points: 1 },
    });
    await sessions.act({ id, action: finish });
    const listed = await sessions.list({ gameId });

    for (const action of [
      { type: 'UNDO', decision: 1 },
      revealClue,
      finish,
    ] as const) {
      await expect(sessions.act({ id, action })).rejects.toThrow(
        expect.objectContaining({
          code: 'BAD_REQUEST',
          message: 'The session is finished.',
        }),
      );
    }

    expect(await sessions.list({ gameId })).toEqual(listed);
  });

  it("shows the final scoreboard at the audience's link, then and whenever it's opened", async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({ id, action: revealClue });
    await sessions.act({
      id,
      action: { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true },
    });
    const watch = () =>
      following(
        callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
      );
    const watching = await watch();
    expect(await watching()).toMatchObject({ finished: false });

    await sessions.act({ id, action: finish });

    for (const nextView of [watching, await watch()]) {
      expect(await nextView()).toEqual({
        finished: true,
        scoreboard: [
          { name: 'Owls', score: 5 },
          { name: 'Larks', score: 0 },
        ],
        serverTime: expect.any(Number),
        version: SCREENS_VERSION,
      });
    }
  });
});

describe("a game's sessions", () => {
  it('are listed newest first, with their teams and scores, and leave out other games', async () => {
    const { author, gameId, id: first, sessions } = await startedSession();
    const { id: second } = await sessions.start({
      gameId,
      competition: 'COOPERATIVE',
      teamNames: ['Everyone'],
    });
    const other = await makeGame(author, [[(await makeQuestion(author)).id]]);
    await sessions.start({ gameId: other, ...twoTeams });
    const [, larks] = (await sessions.get({ id: first })).state.teams;
    await sessions.act({
      id: first,
      action: { type: 'AWARD_POINTS', teamId: larks!.id, points: 4 },
    });

    expect(await sessions.list({ gameId })).toEqual([
      {
        id: second,
        status: 'UNFINISHED',
        startedAt: expect.any(Date),
        finishedAt: null,
        teams: [{ name: 'Everyone', score: 0 }],
      },
      {
        id: first,
        status: 'UNFINISHED',
        startedAt: expect.any(Date),
        finishedAt: null,
        teams: [
          { name: 'Owls', score: 0 },
          { name: 'Larks', score: 4 },
        ],
      },
    ]);
  });

  it('are none for a game never played', async () => {
    const author = await makeAuthor();
    const gameId = await makeGame(author, []);

    expect(await callerFor(author).sessions.list({ gameId })).toEqual([]);
  });

  it('keep the earlier result intact when the game is played again', async () => {
    const { gameId, id: first, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id: first })).state.teams;
    await sessions.act({ id: first, action: revealClue });
    await sessions.act({
      id: first,
      action: { type: 'JUDGE_ANSWER', teamId: owls!.id, correct: true },
    });
    await sessions.act({ id: first, action: { type: 'FINISH' } });
    const [result] = await sessions.list({ gameId });
    const finished = await sessions.get({ id: first });

    const { id: second } = await sessions.start({ gameId, ...twoTeams });
    const fresh = await sessions.get({ id: second });
    expect(fresh.state).toMatchObject({
      ...outSoFar({ cluesRevealed: 0, verdicts: [] }),
      teams: [{ score: 0 }, { score: 0 }],
      result: null,
    });
    expect(fresh.audienceIdentifier).not.toBe(finished.audienceIdentifier);
    await sessions.act({ id: second, action: revealClue });

    expect(await sessions.list({ gameId })).toEqual([
      expect.objectContaining({ id: second, status: 'UNFINISHED' }),
      result,
    ]);
    expect(await sessions.get({ id: first })).toEqual(finished);
  });

  it('show the scores of one saved by an older version', async () => {
    const { gameId, id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    await sessions.act({
      id,
      action: { type: 'AWARD_POINTS', teamId: owls!.id, points: 2 },
    });
    await forget(id, 'progress', 'result');

    expect(await sessions.list({ gameId })).toMatchObject([
      { status: 'UNFINISHED', teams: [{ score: 2 }, { score: 0 }] },
    ]);
  });
});

describe('an action sent again', () => {
  it('is applied once, by its key', async () => {
    const { id, sessions } = await startedSession();
    const [owls] = (await sessions.get({ id })).state.teams;
    const award = {
      id,
      key: crypto.randomUUID(),
      action: { type: 'AWARD_POINTS', teamId: owls!.id, points: 2 },
    } as const;

    const first = await sessions.act(award);
    const again = await sessions.act(award);

    expect(again).toEqual(first);
    expect((await sessions.get({ id })).state.teams[0]!.score).toBe(2);
  });
});

describe('the version of what the screens are sent', () => {
  it('comes with everything either screen gets', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextUpdate = await following(sessions.updates({ id }));
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    const version = { version: SCREENS_VERSION };

    expect(await sessions.get({ id })).toMatchObject(version);
    expect(await nextUpdate()).toMatchObject(version);
    expect(await nextView()).toMatchObject(version);
    expect(await sessions.act({ id, action: revealClue })).toMatchObject(
      version,
    );
    expect(await nextUpdate()).toMatchObject(version);
    expect(await nextView()).toMatchObject(version);
    await sessions.newAudienceIdentifier({ id });
    expect(await nextUpdate()).toMatchObject(version);
  });
});

describe('refusing an action', () => {
  it('refuses a 5th clue, and leaves the state and log as they were', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({
      gameId: await makeGame(author, [[question.id]]),
      ...twoTeams,
    });
    for (let clue = 1; clue <= 4; clue++) {
      await sessions.act({ id, action: revealClue });
    }

    await expect(sessions.act({ id, action: revealClue })).rejects.toThrow(
      expect.objectContaining({
        code: 'BAD_REQUEST',
        message: 'Every clue is already revealed.',
      }),
    );
    expect(currentPlay((await sessions.get({ id })).state)).toMatchObject({
      cluesRevealed: 4,
    });
    expect(await prisma.sessionAction.count({ where: { sessionId: id } })).toBe(
      4,
    );
  });

  it('takes actions sent at once one after another, each checked against the last', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({
      gameId: await makeGame(author, [[question.id]]),
      ...twoTeams,
    });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => sessions.act({ id, action: revealClue })),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(4);
    expect(currentPlay((await sessions.get({ id })).state)).toMatchObject({
      cluesRevealed: 4,
    });
    expect(
      (
        await prisma.sessionAction.findMany({
          where: { sessionId: id },
          orderBy: { sequence: 'asc' },
        })
      ).map((action) => action.sequence),
    ).toEqual([1, 2, 3, 4]);
  });
});

describe("a session's snapshot", () => {
  it('keeps a question as it was when the session started; a new session gets the edit', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const sessions = callerFor(author).sessions;
    const before = await sessions.start({ gameId, ...twoTeams });

    const edited = { ...planets, connection: 'Inner planets' };
    await callerFor(author).questions.save({
      id: question.id,
      difficulty: null,
      content: edited,
    });
    const after = await sessions.start({ gameId, ...twoTeams });

    const contentOf = async (id: string) =>
      (await sessions.get({ id })).snapshot.rounds[0]!.questions[0]!.content;
    expect(await contentOf(before.id)).toEqual(planets);
    expect(await contentOf(after.id)).toEqual(edited);
  });

  it('keeps a question converted since as it was; a new session leaves it out of its old round', async () => {
    const author = await makeAuthor();
    const kept = await makeQuestion(author);
    const converted = await makeQuestion(author);
    const gameId = await makeGame(author, [[kept.id, converted.id]]);
    const sessions = callerFor(author).sessions;
    const before = await sessions.start({ gameId, ...twoTeams });

    await callerFor(author).questions.convert({
      id: converted.id,
      from: 'CONNECTIONS',
    });
    const after = await sessions.start({ gameId, ...twoTeams });

    const questionsOf = async (id: string) =>
      (await sessions.get({ id })).snapshot.rounds[0]!.questions;
    expect(await questionsOf(before.id)).toEqual([
      expect.objectContaining({ id: kept.id }),
      {
        id: converted.id,
        codename: converted.codename,
        roundType: 'CONNECTIONS',
        content: planets,
      },
    ]);
    expect((await questionsOf(after.id)).map((q) => q.id)).toEqual([kept.id]);
  });

  it('leaves out incomplete questions', async () => {
    const author = await makeAuthor();
    const finished = await makeQuestion(author);
    const unfinished = await makeQuestion(author, {
      ...planets,
      connection: '',
    });
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({
      gameId: await makeGame(author, [[unfinished.id, finished.id]]),
      ...twoTeams,
    });

    expect(
      (await sessions.get({ id })).snapshot.rounds.map((round) =>
        round.questions.map((q) => q.codename),
      ),
    ).toEqual([[finished.codename]]);
  });

  it(
    'holds the whole game, however its start falls among saves of it',
    async () => {
      const author = await makeAuthor();
      const questions = [
        await makeQuestion(author),
        await makeQuestion(author),
      ];
      const questionIds = questions.map((question) => question.id);
      const gameId = await makeGame(author, [questionIds]);

      const started = await readWhileWriting(
        () =>
          callerFor(author).games.save({
            id: gameId,
            name: 'Friday night',
            rounds: [{ type: 'CONNECTIONS', questionIds }],
          }),
        () => callerFor(author).sessions.start({ gameId, ...twoTeams }),
      );

      for (const { id } of started) {
        const { snapshot } = await callerFor(author).sessions.get({ id });
        expect(
          snapshot.rounds.map((round) =>
            round.questions.map((question) => question.id),
          ),
        ).toEqual([questionIds]);
      }
    },
    RACE_TIMEOUT_MS,
  );

  it('refuses to start a game with nothing ready to play', async () => {
    const author = await makeAuthor();
    const unfinished = await makeQuestion(author, {
      ...planets,
      connection: '',
    });

    await expect(
      callerFor(author).sessions.start({
        gameId: await makeGame(author, [[unfinished.id]]),
        ...twoTeams,
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'BAD_REQUEST' }));
  });
});

describe('privacy', () => {
  it("keeps an author's games and sessions from everyone else, the administrator included", async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const { id } = await callerFor(author).sessions.start({
      gameId,
      ...twoTeams,
    });
    const admin = await makeAuthor('sessions-admin@example.com');
    vi.stubEnv('ADMIN_EMAILS', admin.email);

    for (const other of [await makeAuthor(), admin]) {
      const sessions = callerFor(other).sessions;
      const notFound = expect.objectContaining({ code: 'NOT_FOUND' });
      await expect(sessions.start({ gameId, ...twoTeams })).rejects.toThrow(
        notFound,
      );
      await expect(sessions.get({ id })).rejects.toThrow(notFound);
      await expect(sessions.list({ gameId })).rejects.toThrow(notFound);
      await expect(sessions.act({ id, action: revealClue })).rejects.toThrow(
        notFound,
      );
      await expect(sessions.reopen({ id })).rejects.toThrow(notFound);
    }
    expect(
      currentPlay((await callerFor(author).sessions.get({ id })).state),
    ).toMatchObject({ cluesRevealed: 0 });
  });

  it('needs someone signed in', async () => {
    const sessions = callerFor(null).sessions;
    const unauthorized = expect.objectContaining({ code: 'UNAUTHORIZED' });

    await expect(
      sessions.start({ gameId: 'any', ...twoTeams }),
    ).rejects.toThrow(unauthorized);
    await expect(sessions.get({ id: 'any' })).rejects.toThrow(unauthorized);
    await expect(sessions.list({ gameId: 'any' })).rejects.toThrow(
      unauthorized,
    );
    await expect(
      sessions.act({ id: 'any', action: revealClue }),
    ).rejects.toThrow(unauthorized);
    await expect(sessions.newAudienceIdentifier({ id: 'any' })).rejects.toThrow(
      unauthorized,
    );
    await expect(sessions.reopen({ id: 'any' })).rejects.toThrow(unauthorized);
    await expect(sessions.updates({ id: 'any' })).rejects.toThrow(unauthorized);
  });

  it("keeps the presenter's updates and the audience link's controls to the author", async () => {
    const { id, sessions } = await startedSession();
    const admin = await makeAuthor('sessions-admin2@example.com');
    vi.stubEnv('ADMIN_EMAILS', admin.email);
    const notFound = expect.objectContaining({ code: 'NOT_FOUND' });

    for (const other of [await makeAuthor(), admin]) {
      const theirs = callerFor(other).sessions;
      await expect(theirs.newAudienceIdentifier({ id })).rejects.toThrow(
        notFound,
      );
      const updates = await following(theirs.updates({ id }));
      await expect(updates()).rejects.toThrow(notFound);
    }
    expect((await sessions.get({ id })).audienceIdentifier).toBeDefined();
  });
});

/** A session of one question, the planets, started by a new author. */
async function startedSession() {
  const author = await makeAuthor();
  const question = await makeQuestion(author);
  const gameId = await makeGame(author, [[question.id]]);
  const sessions = callerFor(author).sessions;
  const { id } = await sessions.start({ gameId, ...twoTeams });
  const { audienceIdentifier } = await sessions.get({ id });
  return { author, gameId, id, sessions, audienceIdentifier };
}

describe('the audience screen', () => {
  it('shows a guest, signed out, where play is, at the identifier as typed', async () => {
    const { audienceIdentifier } = await startedSession();
    expect(audienceIdentifier).toMatch(/^[a-z]+-[a-z]+$/);

    const nextView = await following(
      callerFor(null).sessions.watch({
        identifier: typedOnATv(audienceIdentifier),
      }),
    );

    expect(await nextView()).toEqual({
      finished: false,
      round: 0,
      roundType: 'CONNECTIONS',
      question: 0,
      questionsInRound: 1,
      clueCount: 4,
      clues: [],
      connection: null,
      scoreboard: [
        { name: 'Owls', score: 0 },
        { name: 'Larks', score: 0 },
      ],
      timer: null,
      serverTime: expect.any(Number),
      version: SCREENS_VERSION,
    });
  });

  it('shows a reveal, and takes it away again when the host hides it', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    await nextView();

    await sessions.act({ id, action: revealClue });
    expect(await nextView()).toMatchObject({ clues: [text('Mercury')] });
    await sessions.act({ id, action: { type: 'HIDE_CLUE' } });
    expect(await nextView()).toMatchObject({ clues: [] });
    await sessions.act({ id, action: { type: 'REVEAL_CONNECTION' } });
    expect(await nextView()).toMatchObject({ connection: 'Rocky planets' });
    await sessions.act({ id, action: { type: 'HIDE_CONNECTION' } });
    expect(await nextView()).toMatchObject({ connection: null });
  });

  it('never sends a hidden clue, the connection before it is out, or the explanation', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    const received = [await nextView()];
    await sessions.act({ id, action: revealClue });
    received.push(await nextView());
    await sessions.act({ id, action: revealClue });
    received.push(await nextView());

    const sent = JSON.stringify(received);
    expect(sent).toContain('Venus');
    for (const hidden of ['Earth', 'Mars', 'Rocky planets', 'inner planets']) {
      expect(sent).not.toContain(hidden);
    }
  });

  it('finds no session at an identifier no session has', async () => {
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: 'nobodys-identifier' }),
    );

    await expect(nextView()).rejects.toThrow(
      expect.objectContaining({ code: 'NOT_FOUND' }),
    );
  });

  it('cuts off the old link when the host makes a new one', async () => {
    const { id, sessions, audienceIdentifier: old } = await startedSession();
    const watchingOld = await following(
      callerFor(null).sessions.watch({ identifier: old }),
    );
    await watchingOld();

    const { audienceIdentifier } = await sessions.newAudienceIdentifier({ id });

    const notFound = expect.objectContaining({ code: 'NOT_FOUND' });
    expect(audienceIdentifier).not.toBe(old);
    await expect(watchingOld()).rejects.toThrow(notFound);
    const openingOld = await following(
      callerFor(null).sessions.watch({ identifier: old }),
    );
    await expect(openingOld()).rejects.toThrow(notFound);
    const watchingNew = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    expect(await watchingNew()).toMatchObject({ question: 0, clues: [] });
    expect((await sessions.get({ id })).audienceIdentifier).toBe(
      audienceIdentifier,
    );
  });

  it('never makes the identifier the session already has', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    vi.mocked(makeAudienceIdentifier)
      .mockReturnValueOnce(audienceIdentifier)
      .mockReturnValueOnce('brave-toad');

    expect(await sessions.newAudienceIdentifier({ id })).toEqual({
      audienceIdentifier: 'brave-toad',
    });
  });

  it("draws again when another session's identifier comes up", async () => {
    const first = await startedSession();
    vi.mocked(makeAudienceIdentifier)
      .mockReturnValueOnce(first.audienceIdentifier)
      .mockReturnValueOnce('calm-frog');

    const second = await startedSession();

    expect(second.audienceIdentifier).toBe('calm-frog');
  });
});

describe("the presenter's updates", () => {
  it('sends the state and identifier now, then after every change', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextUpdate = await following(sessions.updates({ id }));

    expect(await nextUpdate()).toEqual({
      state: expect.objectContaining({
        round: 0,
        question: 0,
        progress: [
          [
            {
              play: expect.objectContaining({
                cluesRevealed: 0,
                connectionRevealed: false,
              }),
              left: null,
            },
          ],
        ],
      }),
      sequence: 0,
      audienceIdentifier,
      serverTime: expect.any(Number),
      version: SCREENS_VERSION,
    });
    await sessions.act({ id, action: revealClue });
    expect(await nextUpdate()).toEqual({
      state: expect.objectContaining({
        round: 0,
        question: 0,
        progress: [
          [
            {
              play: expect.objectContaining({
                cluesRevealed: 1,
                connectionRevealed: false,
              }),
              left: null,
            },
          ],
        ],
      }),
      sequence: 1,
      serverTime: expect.any(Number),
      version: SCREENS_VERSION,
    });
    const made = await sessions.newAudienceIdentifier({ id });
    expect(await nextUpdate()).toEqual({
      audienceIdentifier: made.audienceIdentifier,
      serverTime: expect.any(Number),
      version: SCREENS_VERSION,
    });
  });

  it('numbers every state alike, updated, replied or read, so a screen keeps the newest', async () => {
    const { id, sessions } = await startedSession();
    const nextUpdate = await following(sessions.updates({ id }));
    expect((await nextUpdate()).sequence).toBe(0);
    expect((await sessions.get({ id })).sequence).toBe(0);

    for (const sequence of [1, 2]) {
      const { state, ...numbered } = await sessions.act({
        id,
        action: revealClue,
      });

      expect(currentPlay(state)).toMatchObject({ cluesRevealed: sequence });
      expect(numbered).toMatchObject({ sequence });
      expect(await nextUpdate()).toMatchObject({ state, sequence });
      expect(await sessions.get({ id })).toMatchObject({ state, sequence });
    }
    // One refused takes no number
    await expect(
      sessions.act({ id, action: { type: 'TIME_UP' } }),
    ).rejects.toThrow();
    expect((await sessions.get({ id })).sequence).toBe(2);

    const reopened = await following(sessions.updates({ id }));
    expect(await reopened()).toMatchObject({
      state: outSoFar({ cluesRevealed: 2 }),
      sequence: 2,
    });
  });
});
