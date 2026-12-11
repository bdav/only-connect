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
import { CUSTOM_DEFAULT_SETTINGS, makeAudienceIdentifier } from 'game';
import { createTestPrisma } from '../test-helpers.js';
import { type SignedInUser } from '../context.js';
import { appRouter } from './index.js';

// The real generator, which a test can make draw given identifiers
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
});

function callerFor(user: SignedInUser | null) {
  return appRouter.createCaller(
    { prisma, user, authSessionToken: null },
    { signal: screensOpen.signal },
  );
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

describe('playing a session', () => {
  it('reveals clues one at a time, then the connection, then moves on', async () => {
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
    expect(
      await sessions.act({ id, action: { type: 'REVEAL_CONNECTION' } }),
    ).toEqual({
      round: 0,
      question: 0,
      cluesRevealed: 2,
      connectionRevealed: true,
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
    await expect(sessions.newAudienceIdentifier({ id: 'any' })).rejects.toThrow(
      unauthorized,
    );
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
  const { id } = await sessions.start({ gameId });
  const { audienceIdentifier } = await sessions.get({ id });
  return { author, id, sessions, audienceIdentifier };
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
      round: 0,
      roundType: 'CONNECTIONS',
      question: 0,
      questionsInRound: 1,
      clueCount: 4,
      clues: [],
      connection: null,
    });
  });

  it('shows a reveal, and takes it away again when the host hides it', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextView = await following(
      callerFor(null).sessions.watch({ identifier: audienceIdentifier }),
    );
    await nextView();

    await sessions.act({ id, action: revealClue });
    expect((await nextView()).clues).toEqual([text('Mercury')]);
    await sessions.act({ id, action: { type: 'HIDE_CLUE' } });
    expect((await nextView()).clues).toEqual([]);
    await sessions.act({ id, action: { type: 'REVEAL_CONNECTION' } });
    expect((await nextView()).connection).toBe('Rocky planets');
    await sessions.act({ id, action: { type: 'HIDE_CONNECTION' } });
    expect((await nextView()).connection).toBeNull();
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
      .mockReturnValueOnce('brave-narwhal');

    expect(await sessions.newAudienceIdentifier({ id })).toEqual({
      audienceIdentifier: 'brave-narwhal',
    });
  });

  it("draws again when another session's identifier comes up", async () => {
    const first = await startedSession();
    vi.mocked(makeAudienceIdentifier)
      .mockReturnValueOnce(first.audienceIdentifier)
      .mockReturnValueOnce('calm-yak');

    const second = await startedSession();

    expect(second.audienceIdentifier).toBe('calm-yak');
  });
});

describe("the presenter's updates", () => {
  it('sends the state and identifier now, then after every change', async () => {
    const { id, sessions, audienceIdentifier } = await startedSession();
    const nextUpdate = await following(sessions.updates({ id }));

    expect(await nextUpdate()).toEqual({
      state: {
        round: 0,
        question: 0,
        cluesRevealed: 0,
        connectionRevealed: false,
      },
      audienceIdentifier,
    });
    await sessions.act({ id, action: revealClue });
    expect(await nextUpdate()).toEqual({
      state: {
        round: 0,
        question: 0,
        cluesRevealed: 1,
        connectionRevealed: false,
      },
    });
    const made = await sessions.newAudienceIdentifier({ id });
    expect(await nextUpdate()).toEqual({
      audienceIdentifier: made.audienceIdentifier,
    });
  });
});
