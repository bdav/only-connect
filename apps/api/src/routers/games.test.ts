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
import {
  RACE_TIMEOUT_MS,
  createTestPrisma,
  readWhileWriting,
} from '../test-helpers.js';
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
async function makeAuthor(email = `games${++emails}@example.com`) {
  const user = await prisma.user.create({
    data: { email, passwordHash: 'unused' },
  });
  return { id: user.id, email: user.email };
}

const text = (value: string) => ({ kind: 'text' as const, text: value });

const complete = {
  clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
  connection: 'Rocky planets',
  explanation: '',
};

/** A Connections question in the author's bank, Ready unless asked not to be. */
async function makeQuestion(author: SignedInUser, { playable = true } = {}) {
  const caller = callerFor(author).questions;
  const question = await caller.create({ roundType: 'CONNECTIONS' });
  if (playable) {
    await caller.save({
      id: question.id,
      difficulty: null,
      content: complete,
    });
  }
  return question;
}

describe('building a game', () => {
  it('starts a game as Custom, with the Custom default settings', async () => {
    const author = await makeAuthor();

    const { id } = await callerFor(author).games.create();

    // Nothing shows them until milestone 4, so they're read from the database
    expect(
      await prisma.game.findUnique({
        where: { id },
        select: { ruleset: true, settings: true },
      }),
    ).toEqual({ ruleset: 'CUSTOM', settings: CUSTOM_DEFAULT_SETTINGS });
  });

  it('keeps its name, rounds and question order through a reload', async () => {
    const author = await makeAuthor();
    const [a, b, c] = [
      await makeQuestion(author),
      await makeQuestion(author),
      await makeQuestion(author),
    ];
    const { id } = await callerFor(author).games.create();

    await callerFor(author).games.save({
      id,
      name: 'Friday night',
      rounds: [
        { type: 'CONNECTIONS', questionIds: [b.id, a.id] },
        { type: 'CONNECTIONS', questionIds: [c.id] },
      ],
    });

    const game = await callerFor(author).games.get({ id });
    expect(game.name).toBe('Friday night');
    expect(
      game.rounds.map((round) => ({
        type: round.type,
        codenames: round.questions.map((question) => question.codename),
      })),
    ).toEqual([
      { type: 'CONNECTIONS', codenames: [b.codename, a.codename] },
      { type: 'CONNECTIONS', codenames: [c.codename] },
    ]);
  });
});

describe('a game being saved', () => {
  /** A Ready game, and a save of it as it already is. */
  async function readyGame() {
    const author = await makeAuthor();
    const questions = [await makeQuestion(author), await makeQuestion(author)];
    const { id } = await callerFor(author).games.create();
    const save = () =>
      callerFor(author).games.save({
        id,
        name: 'Friday night',
        rounds: [
          { type: 'CONNECTIONS', questionIds: questions.map((q) => q.id) },
        ],
      });
    await save();
    return {
      id,
      games: callerFor(author).games,
      save,
      codenames: questions.map((q) => q.codename),
    };
  }

  it(
    'opens with all its questions',
    async () => {
      const { id, games, save, codenames } = await readyGame();

      const opened = await readWhileWriting(save, () => games.get({ id }));

      for (const game of opened) {
        expect(
          game.rounds.map((round) => round.questions.map((q) => q.codename)),
        ).toEqual([codenames]);
      }
    },
    RACE_TIMEOUT_MS,
  );

  it(
    'stays Ready in My Games',
    async () => {
      const { games, save } = await readyGame();

      const listed = await readWhileWriting(save, () => games.list());

      for (const myGames of listed) {
        expect(myGames.map((game) => game.readiness.ready)).toEqual([true]);
      }
    },
    RACE_TIMEOUT_MS,
  );
});

describe("a game's readiness", () => {
  it('is Draft while a question is incomplete, naming it by codename, then Ready once it is finished', async () => {
    const author = await makeAuthor();
    const finished = await makeQuestion(author);
    const unfinished = await makeQuestion(author, { playable: false });
    const { id } = await callerFor(author).games.create();

    await callerFor(author).games.save({
      id,
      name: '',
      rounds: [
        { type: 'CONNECTIONS', questionIds: [finished.id, unfinished.id] },
      ],
    });
    expect((await callerFor(author).games.get({ id })).readiness).toEqual({
      ready: false,
      empty: false,
      incomplete: [unfinished.codename],
      outOfPlace: [],
    });

    await callerFor(author).questions.save({
      id: unfinished.id,
      difficulty: null,
      content: complete,
    });
    expect((await callerFor(author).games.get({ id })).readiness).toEqual({
      ready: true,
      empty: false,
      incomplete: [],
      outOfPlace: [],
    });
  });
});

describe('what a round can hold', () => {
  it("refuses another author's question, or none at all, and keeps the game as it was", async () => {
    const author = await makeAuthor();
    const mine = await makeQuestion(author);
    const theirs = await makeQuestion(await makeAuthor());
    const { id } = await callerFor(author).games.create();
    const rounds = [{ type: 'CONNECTIONS' as const, questionIds: [mine.id] }];
    await callerFor(author).games.save({ id, name: 'Kept', rounds });

    for (const questionId of [theirs.id, 'no-such-question']) {
      await expect(
        callerFor(author).games.save({
          id,
          name: 'Changed',
          rounds: [{ type: 'CONNECTIONS', questionIds: [mine.id, questionId] }],
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }

    const game = await callerFor(author).games.get({ id });
    expect(game.name).toBe('Kept');
    expect(game.rounds[0]!.questions.map((q) => q.id)).toEqual([mine.id]);
  });

  it('refuses a question twice in one round, though two rounds may share it', async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const { id } = await callerFor(author).games.create();

    await expect(
      callerFor(author).games.save({
        id,
        name: '',
        rounds: [
          { type: 'CONNECTIONS', questionIds: [question.id, question.id] },
        ],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await callerFor(author).games.save({
      id,
      name: '',
      rounds: [
        { type: 'CONNECTIONS', questionIds: [question.id] },
        { type: 'CONNECTIONS', questionIds: [question.id] },
      ],
    });
    expect((await callerFor(author).games.get({ id })).rounds).toHaveLength(2);
  });

  it('refuses a question of another round type', async () => {
    const author = await makeAuthor();
    const sequence = await callerFor(author).questions.create({
      roundType: 'SEQUENCES',
    });
    const { id } = await callerFor(author).games.create();

    await expect(
      callerFor(author).games.save({
        id,
        name: '',
        rounds: [{ type: 'CONNECTIONS', questionIds: [sequence.id] }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('a game holding a question converted since', () => {
  /** A game of a Ready question and one converted to a Sequence since. */
  async function holdingConverted() {
    const author = await makeAuthor();
    const kept = await makeQuestion(author);
    const converted = await makeQuestion(author);
    const { id } = await callerFor(author).games.create();
    const rounds = [
      {
        type: 'CONNECTIONS' as const,
        questionIds: [kept.id, converted.id],
      },
    ];
    await callerFor(author).games.save({ id, name: 'Pub Quiz', rounds });
    await callerFor(author).questions.convert({
      id: converted.id,
      from: 'CONNECTIONS',
    });
    return { games: callerFor(author).games, id, kept, converted, rounds };
  }

  it('keeps it where it is, out of place, and not Ready until it goes', async () => {
    const { games, id, kept, converted, rounds } = await holdingConverted();

    expect((await games.get({ id })).readiness).toEqual({
      ready: false,
      empty: false,
      incomplete: [],
      outOfPlace: [{ codename: converted.codename, roundType: 'SEQUENCES' }],
    });
    expect(
      (await games.list()).find((game) => game.id === id)?.readiness.ready,
    ).toBe(false);

    await games.save({
      id,
      name: 'Pub Quiz, renamed',
      rounds: [{ ...rounds[0]!, questionIds: [converted.id, kept.id] }],
    });
    expect(
      (await games.get({ id })).rounds[0]!.questions.map((q) => q.id),
    ).toEqual([converted.id, kept.id]);

    await games.save({
      id,
      name: 'Pub Quiz',
      rounds: [{ ...rounds[0]!, questionIds: [kept.id] }],
    });
    expect((await games.get({ id })).readiness.ready).toBe(true);
  });

  it("refuses it in a round of another type it isn't already in, and once taken out, back in its old one", async () => {
    const { games, id, kept, converted } = await holdingConverted();

    for (const rounds of [
      [
        { type: 'CONNECTIONS' as const, questionIds: [kept.id] },
        { type: 'WALL' as const, questionIds: [converted.id] },
      ],
      [
        { type: 'CONNECTIONS' as const, questionIds: [kept.id, converted.id] },
        { type: 'CONNECTIONS' as const, questionIds: [kept.id, converted.id] },
      ],
    ]) {
      await expect(
        games.save({ id, name: 'Pub Quiz', rounds }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    }

    await games.save({
      id,
      name: 'Pub Quiz',
      rounds: [{ type: 'CONNECTIONS', questionIds: [kept.id] }],
    });
    await expect(
      games.save({
        id,
        name: 'Pub Quiz',
        rounds: [{ type: 'CONNECTIONS', questionIds: [kept.id, converted.id] }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('games and the bank', () => {
  it('finds a question created for a game in the bank, and keeps it there once removed', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).games.create();
    // As the builder creates one in place: a new question, then the game saved with it
    const created = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });
    await callerFor(author).games.save({
      id,
      name: '',
      rounds: [{ type: 'CONNECTIONS', questionIds: [created.id] }],
    });
    const bank = async () =>
      (await callerFor(author).questions.list()).map((q) => q.id);
    expect(await bank()).toContain(created.id);

    await callerFor(author).games.save({
      id,
      name: '',
      rounds: [{ type: 'CONNECTIONS', questionIds: [] }],
    });

    expect(await bank()).toContain(created.id);
    expect((await callerFor(author).games.get({ id })).rounds).toEqual([
      { type: 'CONNECTIONS', questions: [] },
    ]);
  });

  it('shows an edit to a question in every game that uses it', async () => {
    const author = await makeAuthor();
    const shared = await makeQuestion(author, { playable: false });
    const games = [
      await callerFor(author).games.create(),
      await callerFor(author).games.create(),
    ];
    for (const { id } of games) {
      await callerFor(author).games.save({
        id,
        name: '',
        rounds: [{ type: 'CONNECTIONS', questionIds: [shared.id] }],
      });
    }

    await callerFor(author).questions.save({
      id: shared.id,
      difficulty: 'EASY',
      content: complete,
    });

    for (const { id } of games) {
      const game = await callerFor(author).games.get({ id });
      expect(game.rounds[0]!.questions[0]).toMatchObject({
        title: 'Rocky planets',
        difficulty: 'EASY',
        playable: true,
      });
      expect(game.readiness.ready).toBe(true);
    }
  });
});

describe('My Games', () => {
  it("lists the author's own games, last edited first, each Draft or Ready", async () => {
    const author = await makeAuthor();
    const question = await makeQuestion(author);
    const empty = await callerFor(author).games.create();
    const full = await callerFor(author).games.create();
    await callerFor(author).games.save({
      id: full.id,
      name: 'Full',
      rounds: [{ type: 'CONNECTIONS', questionIds: [question.id] }],
    });

    const listed = await callerFor(author).games.list();

    expect(listed).toEqual([
      {
        id: full.id,
        name: 'Full',
        readiness: {
          ready: true,
          empty: false,
          incomplete: [],
          outOfPlace: [],
        },
      },
      {
        id: empty.id,
        name: '',
        readiness: {
          ready: false,
          empty: true,
          incomplete: [],
          outOfPlace: [],
        },
      },
    ]);
  });
});

describe("another author's games", () => {
  it('stay out of sight and untouched, even for the administrator', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'gameboss@example.com');
    const owner = await makeAuthor();
    const admin = await makeAuthor('gameboss@example.com');
    const other = await makeAuthor();
    const { id } = await callerFor(owner).games.create();
    await callerFor(owner).games.save({ id, name: 'Private', rounds: [] });

    for (const outsider of [admin, other]) {
      await expect(callerFor(outsider).games.get({ id })).rejects.toMatchObject(
        { code: 'NOT_FOUND' },
      );
      await expect(
        callerFor(outsider).games.save({ id, name: 'Mine now', rounds: [] }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(
        (await callerFor(outsider).games.list()).map((game) => game.id),
      ).not.toContain(id);
    }
    expect((await callerFor(owner).games.get({ id })).name).toBe('Private');
  });

  it('asks a signed-out visitor to sign in', async () => {
    await expect(callerFor(null).games.create()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    await expect(callerFor(null).games.list()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });
});
