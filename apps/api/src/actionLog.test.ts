import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { type Prisma, type PrismaClient } from '@prisma/client';
import { currentPlay, InvalidActionError, type PlayState } from 'game';
import {
  appendAction,
  followSession,
  readSession,
  saveAudienceIdentifier,
  type SessionAccess,
} from './actionLog.js';
import { appRouter } from './routers/index.js';
import { createTestPrisma } from './test-helpers.js';

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

// Ends everything a test follows, as a screen closing would
let screensOpen = new AbortController();

afterEach(() => {
  screensOpen.abort();
  screensOpen = new AbortController();
});

/** Takes what following a session gives, one at a time. */
function following(access: SessionAccess, client = prisma) {
  const changes = followSession(client, access, screensOpen.signal);
  return async () => {
    const change = await changes.next();
    if (change.done) throw new Error('Following the session ended.');
    return change.value;
  };
}

const text = (value: string) => ({ kind: 'text' as const, text: value });

/** Planets, with its clues and connection hidden, in a new author's session. */
async function startedSession() {
  const user = await prisma.user.create({
    data: { email: `${crypto.randomUUID()}@example.com`, passwordHash: '-' },
  });
  const { questions, games, sessions } = appRouter.createCaller({
    prisma,
    user,
    authSessionToken: null,
  });
  const question = await questions.create({ roundType: 'CONNECTIONS' });
  await questions.save({
    id: question.id,
    difficulty: null,
    content: {
      clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
      connection: 'Rocky planets',
      explanation: '',
    },
  });
  const game = await games.create();
  await games.save({
    id: game.id,
    name: 'Friday night',
    rounds: [{ type: 'CONNECTIONS', questionIds: [question.id] }],
  });
  const { id } = await sessions.start({
    gameId: game.id,
    competition: 'COOPERATIVE',
    teamNames: ['Everyone'],
  });
  return {
    byServer: { id, by: 'SERVER' } as const,
    byHost: { id, by: { hostId: user.id } },
  };
}

const revealClue = { type: 'REVEAL_CLUE' } as const;

/** A state on the game's only question, with what's out of it. */
const outSoFar = (play: Partial<PlayState<'CONNECTIONS'>>) => ({
  progress: [[{ play }]],
});

describe('appending an action', () => {
  it('saves one the server takes itself, with the state it leads to', async () => {
    const { byServer, byHost } = await startedSession();
    const nextChange = following(byHost);
    await nextChange();

    const saved = await appendAction(prisma, byServer, revealClue);

    expect(saved).toMatchObject({
      state: outSoFar({ cluesRevealed: 1 }),
      sequence: 1,
    });
    for (const reader of [byServer, byHost]) {
      expect(await readSession(prisma, reader)).toMatchObject(saved);
    }
    expect((await nextChange()).changed).toEqual(saved);
  });

  it("applies actions sent at once one after another, the host's and the server's alike", async () => {
    const { byServer, byHost } = await startedSession();

    const results = await Promise.allSettled(
      [byHost, byServer, byHost, byServer, byHost, byServer].map((access) =>
        appendAction(prisma, access, revealClue),
      ),
    );

    // A 5th clue and a 6th can't be revealed, as each is checked against the
    // state the one before it led to
    const saved = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const refused = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    );
    saved.sort((a, b) => a.sequence - b.sequence);
    expect(saved).toMatchObject(
      [1, 2, 3, 4].map((nth) => ({
        sequence: nth,
        state: outSoFar({ cluesRevealed: nth }),
      })),
    );
    expect(refused).toEqual([
      expect.any(InvalidActionError),
      expect.any(InvalidActionError),
    ]);
    expect(await readSession(prisma, byHost)).toMatchObject({
      state: outSoFar({ cluesRevealed: 4 }),
      sequence: 4,
    });
  });

  it('tells nobody of an action whose save fails as it commits', async () => {
    const { byServer } = await startedSession();
    const nextChange = following(byServer);
    await nextChange();

    // Fails only once everything is written, and is rolled back
    const failing = {
      $transaction: (save: (tx: Prisma.TransactionClient) => unknown) =>
        prisma.$transaction(async (tx) => {
          await save(tx);
          throw new Error('The commit failed.');
        }),
    } as unknown as PrismaClient;
    await expect(appendAction(failing, byServer, revealClue)).rejects.toThrow(
      'The commit failed.',
    );
    await appendAction(prisma, byServer, { type: 'REVEAL_CONNECTION' });

    // The first change heard is the one that was saved
    expect((await nextChange()).changed).toMatchObject({
      state: outSoFar({ cluesRevealed: 0, connectionRevealed: true }),
      sequence: 1,
    });
  });
});

describe('following a session', () => {
  it('misses nothing saved as it starts, and never goes back to an older state', async () => {
    const { byServer } = await startedSession();
    // Two actions land just before the session is read, and one just after
    const busy = prisma.$extends({
      query: {
        gameSession: {
          async $allOperations({ args, query }) {
            await appendAction(prisma, byServer, revealClue);
            await appendAction(prisma, byServer, revealClue);
            const read = await query(args);
            await appendAction(prisma, byServer, revealClue);
            return read;
          },
        },
      },
    }) as unknown as PrismaClient;
    const nextChange = following(byServer, busy);

    const followed = [];
    do followed.push((await nextChange()).session);
    while (followed.at(-1)!.sequence < 3);

    const sequences = followed.map(({ sequence }) => sequence);
    expect(sequences[0]).toBe(2);
    expect(sequences).toEqual([...sequences].sort());
    expect(currentPlay(followed.at(-1)!.state)).toMatchObject({
      cluesRevealed: 3,
    });
  });

  it('tells of a new Audience Identifier, apart from the state', async () => {
    const { byHost } = await startedSession();
    const nextChange = following(byHost);
    const { session } = await nextChange();

    await saveAudienceIdentifier(prisma, byHost, 'brave-toad');

    expect(await nextChange()).toEqual({
      session: { ...session, audienceIdentifier: 'brave-toad' },
      changed: { audienceIdentifier: 'brave-toad' },
    });
    expect(await readSession(prisma, byHost)).toMatchObject({
      audienceIdentifier: 'brave-toad',
    });
  });
});

describe('reaching a session', () => {
  it("finds no session of another author's, and changes nothing in it", async () => {
    const { byServer, byHost } = await startedSession();
    const { byHost: another } = await startedSession();
    const before = await readSession(prisma, byServer);
    const asAnother = { id: byHost.id, by: another.by };
    const notFound = expect.objectContaining({ code: 'NOT_FOUND' });

    await expect(readSession(prisma, asAnother)).rejects.toThrow(notFound);
    await expect(following(asAnother)()).rejects.toThrow(notFound);
    await expect(appendAction(prisma, asAnother, revealClue)).rejects.toThrow(
      notFound,
    );
    await expect(
      saveAudienceIdentifier(prisma, asAnother, 'calm-frog'),
    ).rejects.toThrow(notFound);
    expect(await readSession(prisma, byServer)).toEqual(before);
  });

  it("finds no session that isn't there, even for the server", async () => {
    const missing = { id: 'nobodys', by: 'SERVER' } as const;
    const notFound = expect.objectContaining({ code: 'NOT_FOUND' });

    await expect(readSession(prisma, missing)).rejects.toThrow(notFound);
    await expect(appendAction(prisma, missing, revealClue)).rejects.toThrow(
      notFound,
    );
  });
});
