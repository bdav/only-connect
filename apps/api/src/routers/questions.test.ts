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
import { makeCodename } from 'game';
import {
  RACE_TIMEOUT_MS,
  createTestPrisma,
  readWhileWriting,
} from '../test-helpers.js';
import { type SignedInUser } from '../context.js';
import { appRouter } from './index.js';

// The real generator, which a test can make draw given codenames
vi.mock('game', async (importOriginal) => {
  const game = await importOriginal<typeof import('game')>();
  return { ...game, makeCodename: vi.fn(game.makeCodename) };
});

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function callerFor(user: SignedInUser | null) {
  return appRouter.createCaller({ prisma, user, authSessionToken: null });
}

let emails = 0;
async function makeAuthor(email = `author${++emails}@example.com`) {
  const user = await prisma.user.create({
    data: { email, passwordHash: 'unused' },
  });
  return { id: user.id, email: user.email };
}

const text = (value: string) => ({ kind: 'text' as const, text: value });

describe('creating a question', () => {
  it('gives a new Connections question a codename and empty content', async () => {
    const author = await makeAuthor();

    const created = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });

    expect(created.codename).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    const question = await callerFor(author).questions.get({ id: created.id });
    expect(question).toMatchObject({
      codename: created.codename,
      roundType: 'CONNECTIONS',
      playable: false,
      difficulty: null,
      content: {
        clues: [text(''), text(''), text(''), text('')],
        connection: '',
        explanation: '',
      },
    });
  });

  it('draws another codename when the first is taken, by any author', async () => {
    const [first, second] = [await makeAuthor(), await makeAuthor()];
    const taken = await callerFor(first).questions.create({
      roundType: 'CONNECTIONS',
    });
    vi.mocked(makeCodename)
      .mockReturnValueOnce(taken.codename)
      .mockReturnValueOnce('Untaken Codename');

    const next = await callerFor(second).questions.create({
      roundType: 'CONNECTIONS',
    });

    expect(next.codename).toBe('Untaken Codename');
  });

  it('asks a signed-out visitor to sign in', async () => {
    await expect(
      callerFor(null).questions.create({ roundType: 'CONNECTIONS' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('saving a question', () => {
  const complete = {
    clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
    connection: 'Rocky planets',
    explanation: '',
  };

  it('saves an incomplete question as it is, still a draft', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });
    const halfWritten = {
      ...complete,
      clues: [text('Mercury'), text('Venus'), text(''), text('')],
    };

    const saved = await callerFor(author).questions.save({
      id,
      difficulty: 'EASY',
      content: halfWritten,
    });

    expect(saved.playable).toBe(false);
    expect(await callerFor(author).questions.get({ id })).toMatchObject({
      difficulty: 'EASY',
      content: halfWritten,
      playable: false,
    });
  });

  it('turns Ready once the last required field is filled in, and back if it is cleared', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });
    const caller = callerFor(author).questions;

    const ready = await caller.save({
      id,
      difficulty: null,
      content: complete,
    });
    const cleared = await caller.save({
      id,
      difficulty: null,
      content: { ...complete, connection: '' },
    });

    expect(ready.playable).toBe(true);
    expect(cleared.playable).toBe(false);
  });

  it('keeps the codename through every edit', async () => {
    const author = await makeAuthor();
    const { id, codename } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });

    await callerFor(author).questions.save({
      id,
      difficulty: 'HARD',
      content: complete,
    });

    expect((await callerFor(author).questions.get({ id })).codename).toBe(
      codename,
    );
  });

  it('titles a question by its connection, worked out on every save', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });
    const caller = callerFor(author).questions;
    const titleOf = async () =>
      (await caller.list()).find((question) => question.id === id)?.title;

    await caller.save({ id, difficulty: null, content: complete });
    expect(await titleOf()).toBe('Rocky planets');

    await caller.save({
      id,
      difficulty: null,
      content: { ...complete, connection: '  ' },
    });
    expect(await titleOf()).toBeNull();
  });

  it('refuses content that is not even a draft', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });

    await expect(
      callerFor(author).questions.save({
        id,
        difficulty: null,
        content: { ...complete, clues: [...complete.clues, text('Jupiter')] },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('a Missing Vowels question', () => {
  const boardGames = {
    category: 'Board games',
    phrases: [
      { text: 'Snakes and ladders', puzzle: 'SNK SNDL DDRS' },
      { text: 'Monopoly', puzzle: 'MN PLY' },
    ],
    explanation: '',
  };

  async function createMissingVowels() {
    const author = await makeAuthor();
    const created = await callerFor(author).questions.create({
      roundType: 'MISSING_VOWELS',
    });
    return { caller: callerFor(author).questions, ...created };
  }

  it('starts with an empty category and one empty phrase', async () => {
    const { caller, id, codename } = await createMissingVowels();

    expect(await caller.get({ id })).toMatchObject({
      codename,
      roundType: 'MISSING_VOWELS',
      playable: false,
      content: {
        category: '',
        phrases: [{ text: '', puzzle: '' }],
        explanation: '',
      },
    });
  });

  it('saves as a draft until it has a category and a phrase with its puzzle', async () => {
    const { caller, id } = await createMissingVowels();
    const halfWritten = {
      ...boardGames,
      phrases: [{ text: 'Monopoly', puzzle: '' }],
    };

    const draft = await caller.save({
      id,
      difficulty: null,
      content: halfWritten,
    });
    expect(draft.playable).toBe(false);
    expect(await caller.get({ id })).toMatchObject({ content: halfWritten });

    const ready = await caller.save({
      id,
      difficulty: 'MEDIUM',
      content: boardGames,
    });
    expect(ready.playable).toBe(true);
    expect(await caller.get({ id })).toMatchObject({
      difficulty: 'MEDIUM',
      content: boardGames,
      playable: true,
    });
  });

  it('saves a puzzle that does not fit its phrase, as a draft', async () => {
    const { caller, id } = await createMissingVowels();
    const mistyped = {
      ...boardGames,
      phrases: [{ text: 'Monopoly', puzzle: 'MN PL' }],
    };

    const saved = await caller.save({
      id,
      difficulty: null,
      content: mistyped,
    });

    expect(saved.playable).toBe(false);
    expect(await caller.get({ id })).toMatchObject({ content: mistyped });
  });

  it('is titled by its category', async () => {
    const { caller, id } = await createMissingVowels();
    const titleOf = async () =>
      (await caller.list()).find((question) => question.id === id)?.title;

    expect(await titleOf()).toBeNull();
    await caller.save({ id, difficulty: null, content: boardGames });
    expect(await titleOf()).toBe('Board games');
  });

  it("refuses another round type's content", async () => {
    const { caller, id } = await createMissingVowels();
    const connections = {
      clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
      connection: 'Rocky planets',
      explanation: '',
    };

    await expect(
      caller.save({ id, difficulty: null, content: connections }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await caller.get({ id })).toMatchObject({
      content: { category: '' },
    });
  });
});

describe('a Sequence', () => {
  const planets = {
    clues: [text('Mercury'), text('Venus'), text('Earth')],
    fourthItem: text('Mars'),
    rule: 'Planets in order from the Sun',
    explanation: '',
  };

  async function createSequence() {
    const author = await makeAuthor();
    const created = await callerFor(author).questions.create({
      roundType: 'SEQUENCES',
    });
    return { caller: callerFor(author).questions, ...created };
  }

  it('starts with 3 empty clues, an empty 4th item and no rule', async () => {
    const { caller, id } = await createSequence();

    expect(await caller.get({ id })).toMatchObject({
      roundType: 'SEQUENCES',
      playable: false,
      content: {
        clues: [text(''), text(''), text('')],
        fourthItem: text(''),
        rule: '',
        explanation: '',
      },
    });
  });

  it('turns Ready once its clues, 4th item and rule are in, titled by its rule', async () => {
    const { caller, id } = await createSequence();
    const listed = async () =>
      (await caller.list()).find((question) => question.id === id);

    const draft = await caller.save({
      id,
      difficulty: null,
      content: { ...planets, rule: '' },
    });
    expect(draft.playable).toBe(false);
    expect(await listed()).toMatchObject({ title: null });

    const ready = await caller.save({
      id,
      difficulty: null,
      content: planets,
    });
    expect(ready.playable).toBe(true);
    expect(await listed()).toMatchObject({
      playable: true,
      title: 'Planets in order from the Sun',
    });
  });

  it("refuses a Connections question's content", async () => {
    const { caller, id } = await createSequence();

    await expect(
      caller.save({
        id,
        difficulty: null,
        content: {
          clues: [text('A'), text('B'), text('C'), text('D')],
          connection: 'Letters',
          explanation: '',
        },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('a Connecting Wall', () => {
  const group = (connection: string, ...clues: string[]) => ({
    clues: clues.map(text),
    connection,
    explanation: '',
  });
  const wall = {
    groups: [
      group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
      group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
      group('Anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
      {
        ...group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
        explanation: 'Feta is the odd one out: not made from cow’s milk',
      },
    ],
  };
  const withLastClue = (last: string) => ({
    groups: [
      ...wall.groups.slice(0, 3),
      group('Cheeses', 'Brie', 'Edam', 'Feta', last),
    ],
  });

  async function createWall() {
    const author = await makeAuthor();
    const created = await callerFor(author).questions.create({
      roundType: 'WALL',
    });
    return { caller: callerFor(author).questions, ...created };
  }

  it('starts with 4 empty groups of 4 clues', async () => {
    const { caller, id, codename } = await createWall();
    const empty = group('', '', '', '', '');

    expect(await caller.get({ id })).toMatchObject({
      codename,
      roundType: 'WALL',
      playable: false,
      content: { groups: [empty, empty, empty, empty] },
    });
  });

  it('turns Ready once all 16 clues and 4 connections are in', async () => {
    const { caller, id } = await createWall();
    const save = (content: typeof wall) =>
      caller.save({ id, difficulty: null, content });

    expect(await save(withLastClue(''))).toEqual({ playable: false });
    expect(await caller.get({ id })).toMatchObject({
      content: withLastClue(''),
    });
    expect(await save(wall)).toEqual({ playable: true });
    expect(await caller.get({ id })).toMatchObject({
      content: wall,
      playable: true,
    });
  });

  it('saves a wall with a clue repeated, as a draft', async () => {
    const { caller, id } = await createWall();
    const repeated = withLastClue('tyne');

    const saved = await caller.save({
      id,
      difficulty: null,
      content: repeated,
    });

    expect(saved.playable).toBe(false);
    expect(await caller.get({ id })).toMatchObject({ content: repeated });
  });

  it('is titled by its connections', async () => {
    const { caller, id } = await createWall();
    const titleOf = async () =>
      (await caller.list()).find((question) => question.id === id)?.title;

    expect(await titleOf()).toBeNull();
    await caller.save({ id, difficulty: null, content: wall });
    expect(await titleOf()).toBe('Rivers · Kings · Anagrams · Cheeses');
  });
});

describe('a Connections question', () => {
  it('refuses Missing Vowels content', async () => {
    const author = await makeAuthor();
    const { id } = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });

    await expect(
      callerFor(author).questions.save({
        id,
        difficulty: null,
        content: { category: 'Board games', phrases: [], explanation: '' },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('My Question Bank', () => {
  it("lists the author's own questions, last edited first", async () => {
    const author = await makeAuthor();
    const older = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });
    const newer = await callerFor(author).questions.create({
      roundType: 'CONNECTIONS',
    });

    const listed = await callerFor(author).questions.list();

    expect(listed.map((question) => question.id)).toEqual([newer.id, older.id]);
    expect(listed[0]).toEqual({
      id: newer.id,
      codename: newer.codename,
      title: null,
      roundType: 'CONNECTIONS',
      difficulty: null,
      playable: false,
    });
  });
});

describe('converting a question', () => {
  const planets = {
    clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
    connection: 'Planets in order from the Sun',
    explanation: 'The rocky ones',
  };

  /** A Ready Connections question of the author's, with a difficulty. */
  async function makeConnections(author: SignedInUser) {
    const questions = callerFor(author).questions;
    const { id, codename } = await questions.create({
      roundType: 'CONNECTIONS',
    });
    await questions.save({ id, difficulty: 'HARD', content: planets });
    return { id, codename, questions };
  }

  it('turns Connections into a Sequence in place, and back, with nothing lost', async () => {
    const { id, codename, questions } = await makeConnections(
      await makeAuthor(),
    );

    const converted = await questions.convert({ id, from: 'CONNECTIONS' });

    const sequence = {
      id,
      codename,
      roundType: 'SEQUENCES',
      difficulty: 'HARD',
      playable: true,
      content: {
        clues: [text('Mercury'), text('Venus'), text('Earth')],
        fourthItem: text('Mars'),
        rule: 'Planets in order from the Sun',
        explanation: 'The rocky ones',
      },
    };
    expect(converted).toEqual(sequence);
    expect(await questions.get({ id })).toEqual(sequence);
    expect((await questions.list()).find((q) => q.id === id)).toMatchObject({
      roundType: 'SEQUENCES',
      title: 'Planets in order from the Sun',
      playable: true,
    });

    await questions.convert({ id, from: 'SEQUENCES' });
    expect(await questions.get({ id })).toEqual({
      id,
      codename,
      roundType: 'CONNECTIONS',
      difficulty: 'HARD',
      playable: true,
      content: planets,
    });
  });

  it('converts once however often it is sent, as when a reply is lost and the author tries again', async () => {
    const { id, questions } = await makeConnections(await makeAuthor());
    const converted = await questions.convert({ id, from: 'CONNECTIONS' });

    expect(await questions.convert({ id, from: 'CONNECTIONS' })).toEqual(
      converted,
    );
    expect(await questions.get({ id })).toEqual(converted);
  });

  it("leaves another author's question alone, even the administrator's attempt, as if it weren't there", async () => {
    vi.stubEnv('ADMIN_EMAILS', 'convertboss@example.com');
    const { id, questions } = await makeConnections(await makeAuthor());

    for (const outsider of [
      await makeAuthor('convertboss@example.com'),
      await makeAuthor(),
    ]) {
      await expect(
        callerFor(outsider).questions.convert({ id, from: 'CONNECTIONS' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect(await questions.get({ id })).toMatchObject({
      roundType: 'CONNECTIONS',
      content: planets,
    });
  });

  it('refuses a wall or a Missing Vowels question, and leaves it as it was', async () => {
    const questions = callerFor(await makeAuthor()).questions;
    for (const roundType of ['WALL', 'MISSING_VOWELS'] as const) {
      const { id } = await questions.create({ roundType });
      const before = await questions.get({ id });

      await expect(
        questions.convert({ id, from: roundType }),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      expect(await questions.get({ id })).toEqual(before);
    }
  });

  it("refuses a save made before converting, so it can't write the old type's content", async () => {
    const { id, questions } = await makeConnections(await makeAuthor());
    const converted = await questions.convert({ id, from: 'CONNECTIONS' });

    await expect(
      questions.save({
        id,
        difficulty: null,
        content: { ...planets, connection: 'Edited before converting' },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await questions.get({ id })).toEqual(converted);
  });

  it(
    "never lets a save in flight as it converts write the old type's content",
    async () => {
      const { id, questions } = await makeConnections(await makeAuthor());

      let roundType: 'CONNECTIONS' | 'SEQUENCES' = 'CONNECTIONS';
      const read = await readWhileWriting(
        // Refused whenever the question is a Sequence by then
        () =>
          questions
            .save({ id, difficulty: null, content: planets })
            .catch(() => {}),
        async () => {
          // There and back, time after time
          await questions.convert({ id, from: roundType });
          roundType = roundType === 'CONNECTIONS' ? 'SEQUENCES' : 'CONNECTIONS';
          return (await questions.get({ id })).roundType;
        },
      );

      // Each read would throw on content of another type than its own
      expect(read).toHaveLength(100);
    },
    RACE_TIMEOUT_MS,
  );
});

describe('the games holding a question', () => {
  it('names each game holding it once, last edited first, and no others', async () => {
    const author = await makeAuthor();
    const questions = callerFor(author).questions;
    const games = callerFor(author).games;
    const { id } = await questions.create({ roundType: 'CONNECTIONS' });
    const other = await questions.create({ roundType: 'CONNECTIONS' });
    const holding = async (name: string, rounds: string[][]) => {
      const game = await games.create();
      await games.save({
        id: game.id,
        name,
        rounds: rounds.map((questionIds) => ({
          type: 'CONNECTIONS',
          questionIds,
        })),
      });
      return game.id;
    };
    const pubQuiz = await holding('Pub Quiz', [[id], [other.id, id]]);
    await holding('Elsewhere', [[other.id]]);
    const christmas = await holding('Christmas Special', [[id]]);

    expect(await questions.gamesHolding({ id })).toEqual([
      { id: christmas, name: 'Christmas Special' },
      { id: pubQuiz, name: 'Pub Quiz' },
    ]);
  });

  it("are another author's to know", async () => {
    const { id } = await callerFor(await makeAuthor()).questions.create({
      roundType: 'CONNECTIONS',
    });

    await expect(
      callerFor(await makeAuthor()).questions.gamesHolding({ id }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe("another author's questions", () => {
  it('stay out of sight and untouched, even for the administrator', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'boss@example.com');
    const owner = await makeAuthor();
    const admin = await makeAuthor('boss@example.com');
    const other = await makeAuthor();
    const { id } = await callerFor(owner).questions.create({
      roundType: 'CONNECTIONS',
    });

    for (const outsider of [admin, other]) {
      await expect(
        callerFor(outsider).questions.get({ id }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(
        callerFor(outsider).questions.save({
          id,
          difficulty: null,
          content: {
            clues: [text('a'), text('b'), text('c'), text('d')],
            connection: 'Letters',
            explanation: '',
          },
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(
        (await callerFor(outsider).questions.list()).map((q) => q.id),
      ).not.toContain(id);
    }
    expect(await callerFor(owner).questions.get({ id })).toMatchObject({
      content: { connection: '' },
      playable: false,
    });
  });
});
