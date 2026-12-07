import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { CUSTOM_DEFAULT_SETTINGS } from 'game';
import { createTestPrisma } from '../test-helpers.js';
import { type SignedInUser } from '../context.js';
import { appRouter } from './index.js';

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function callerFor(user: SignedInUser | null) {
  return appRouter.createCaller({ prisma, user, authSessionToken: null });
}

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
  await caller.save({ id: question.id, title: '', difficulty: null, content });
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

describe('playing a session', () => {
  it('reveals clues one at a time, then the connection and explanation, then moves on', async () => {
    const author = await makeAuthor();
    const first = await makeQuestion(author);
    const second = await makeQuestion(author);
    const gameId = await makeGame(author, [[first.id, second.id]]);
    const sessions = callerFor(author).sessions;

    const { id } = await sessions.start({ gameId });
    expect(await sessions.act({ id, action: revealClue })).toMatchObject({
      cluesRevealed: 1,
    });
    await sessions.act({ id, action: revealClue });
    await sessions.act({ id, action: { type: 'REVEAL_CONNECTION' } });
    expect(
      await sessions.act({ id, action: { type: 'REVEAL_EXPLANATION' } }),
    ).toEqual({
      round: 0,
      question: 0,
      cluesRevealed: 2,
      connectionRevealed: true,
      explanationRevealed: true,
    });
    expect(
      await sessions.act({ id, action: { type: 'NEXT_QUESTION' } }),
    ).toMatchObject({ question: 1, cluesRevealed: 0 });
  });

  it('shows the same state when the presenter reloads', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({ gameId });

    const played = await sessions.act({ id, action: revealClue });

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
    const { id } = await sessions.start({ gameId });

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
    });

    expect(
      await prisma.gameSession.findUnique({
        where: { id },
        select: { ruleset: true, settings: true },
      }),
    ).toEqual({ ruleset: 'CUSTOM', settings: CUSTOM_DEFAULT_SETTINGS });
  });
});

describe('refusing an action', () => {
  it('refuses a 5th clue, and leaves the state and log as they were', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const sessions = callerFor(author).sessions;
    const { id } = await sessions.start({
      gameId: await makeGame(author, [[question.id]]),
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
    expect((await sessions.get({ id })).state.cluesRevealed).toBe(4);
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
    });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => sessions.act({ id, action: revealClue })),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(4);
    expect((await sessions.get({ id })).state.cluesRevealed).toBe(4);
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
    const before = await sessions.start({ gameId });

    const edited = { ...planets, connection: 'Inner planets' };
    await callerFor(author).questions.save({
      id: question.id,
      title: '',
      difficulty: null,
      content: edited,
    });
    const after = await sessions.start({ gameId });

    const contentOf = async (id: string) =>
      (await sessions.get({ id })).snapshot.rounds[0]!.questions[0]!.content;
    expect(await contentOf(before.id)).toEqual(planets);
    expect(await contentOf(after.id)).toEqual(edited);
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
    });

    expect(
      (await sessions.get({ id })).snapshot.rounds.map((round) =>
        round.questions.map((q) => q.codename),
      ),
    ).toEqual([[finished.codename]]);
  });

  it('refuses to start a game with nothing ready to play', async () => {
    const author = await makeAuthor();
    const unfinished = await makeQuestion(author, {
      ...planets,
      connection: '',
    });

    await expect(
      callerFor(author).sessions.start({
        gameId: await makeGame(author, [[unfinished.id]]),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'BAD_REQUEST' }));
  });
});

describe('privacy', () => {
  it("keeps an author's games and sessions from everyone else, the administrator included", async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const gameId = await makeGame(author, [[question.id]]);
    const { id } = await callerFor(author).sessions.start({ gameId });
    const admin = await makeAuthor('sessions-admin@example.com');
    vi.stubEnv('ADMIN_EMAILS', admin.email);

    for (const other of [await makeAuthor(), admin]) {
      const sessions = callerFor(other).sessions;
      const notFound = expect.objectContaining({ code: 'NOT_FOUND' });
      await expect(sessions.start({ gameId })).rejects.toThrow(notFound);
      await expect(sessions.get({ id })).rejects.toThrow(notFound);
      await expect(sessions.act({ id, action: revealClue })).rejects.toThrow(
        notFound,
      );
    }
    expect(
      (await callerFor(author).sessions.get({ id })).state.cluesRevealed,
    ).toBe(0);
  });

  it('needs someone signed in', async () => {
    const sessions = callerFor(null).sessions;
    const unauthorized = expect.objectContaining({ code: 'UNAUTHORIZED' });

    await expect(sessions.start({ gameId: 'any' })).rejects.toThrow(
      unauthorized,
    );
    await expect(sessions.get({ id: 'any' })).rejects.toThrow(unauthorized);
    await expect(
      sessions.act({ id: 'any', action: revealClue }),
    ).rejects.toThrow(unauthorized);
  });
});
