import { describe, expect, it } from 'vitest';
import {
  sessionLeavesOut,
  sessionRounds,
  snapshotSchema,
  takeSnapshot,
  type RoundToSnapshot,
} from './snapshot.js';
import { isPlayable, parseDraft } from './roundContent.js';
import { type RoundType } from './roundTypes.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

const complete = {
  clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
  connection: 'Rocky planets',
  explanation: '',
};

const question = (id: string, content: unknown = complete) => ({
  id,
  codename: `Codename ${id}`,
  roundType: 'CONNECTIONS' as const,
  content,
});

describe("a session's snapshot", () => {
  it('copies every question with its id, in its rounds and order', () => {
    expect(
      takeSnapshot(
        [
          { type: 'CONNECTIONS', questions: [question('q2'), question('q1')] },
          { type: 'CONNECTIONS', questions: [question('q3')] },
        ],
        Math.random,
      ),
    ).toEqual({
      rounds: [
        {
          type: 'CONNECTIONS',
          questions: [question('q2'), question('q1')],
        },
        { type: 'CONNECTIONS', questions: [question('q3')] },
      ],
    });
  });

  it('leaves out incomplete questions, and rounds left with none', () => {
    const unfinished = { ...complete, connection: '' };
    expect(
      takeSnapshot(
        [
          {
            type: 'CONNECTIONS',
            questions: [question('q1', unfinished), question('q2')],
          },
          { type: 'CONNECTIONS', questions: [question('q3', unfinished)] },
          { type: 'CONNECTIONS', questions: [] },
        ],
        Math.random,
      ),
    ).toEqual({
      rounds: [{ type: 'CONNECTIONS', questions: [question('q2')] }],
    });
  });

  it('is empty when nothing is playable', () => {
    expect(takeSnapshot([], Math.random)).toEqual({ rounds: [] });
  });
});

describe('which rounds a session takes', () => {
  type Status = { roundType: RoundType; playable: boolean };
  const ready: Status = { roundType: 'CONNECTIONS', playable: true };
  const draft: Status = { roundType: 'CONNECTIONS', playable: false };
  const phrases: Status = { roundType: 'MISSING_VOWELS', playable: true };
  const tiles: Status = { roundType: 'WALL', playable: true };

  it('keeps the playable questions of every round type', () => {
    expect(
      sessionRounds([
        { type: 'CONNECTIONS', questions: [draft, ready] },
        { type: 'CONNECTIONS', questions: [draft] },
        { type: 'CONNECTIONS', questions: [] },
        { type: 'MISSING_VOWELS', questions: [phrases] },
        { type: 'WALL', questions: [tiles] },
        { type: 'CONNECTIONS', questions: [phrases] },
      ]),
    ).toEqual([
      { type: 'CONNECTIONS', questions: [ready] },
      { type: 'MISSING_VOWELS', questions: [phrases] },
      { type: 'WALL', questions: [tiles] },
    ]);
  });

  const unfinished = { ...complete, connection: '' };
  const group = (connection: string, ...clues: string[]) => ({
    clues: clues.map(text),
    connection,
    explanation: '',
  });
  const wall = {
    ...question('q9', {
      groups: [
        group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
        group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
        group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
        group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
      ],
    }),
    roundType: 'WALL' as const,
  };
  const games: [string, RoundToSnapshot[], boolean][] = [
    ['no rounds', [], false],
    ['an empty round', [{ type: 'CONNECTIONS', questions: [] }], false],
    [
      'only incomplete questions',
      [{ type: 'CONNECTIONS', questions: [question('q1', unfinished)] }],
      false,
    ],
    ['only a wall', [{ type: 'WALL', questions: [wall] }], true],
    [
      'a question Ready among others',
      [
        { type: 'WALL', questions: [wall] },
        {
          type: 'CONNECTIONS',
          questions: [question('q1', unfinished), question('q2')],
        },
      ],
      true,
    ],
  ];

  it.each(games)(
    'finds something to start in a game with %s just when its Snapshot has a round',
    (_, rounds, startable) => {
      // As the game builder has them: with the flag the bank stores on saving
      const flagged = rounds.map(({ type, questions }) => ({
        type,
        questions: questions.map(({ roundType, content }) => {
          const saved = parseDraft(roundType, content);
          return { roundType, playable: saved !== null && isPlayable(saved) };
        }),
      }));

      expect(sessionRounds(flagged).length > 0).toBe(startable);
      expect(takeSnapshot(rounds, Math.random).rounds.length > 0).toBe(
        startable,
      );
    },
  );
});

describe('what a session leaves out', () => {
  const ready = (codename: string) => ({
    codename,
    roundType: 'CONNECTIONS' as RoundType,
    playable: true,
  });
  const draft = (codename: string) => ({ ...ready(codename), playable: false });
  const sequence = (codename: string) => ({
    ...ready(codename),
    roundType: 'SEQUENCES' as RoundType,
  });

  it('names the questions out of place, with their type, and those not Ready, in game order, each once', () => {
    expect(
      sessionLeavesOut([
        {
          type: 'CONNECTIONS',
          questions: [ready('Calm Yak'), sequence('Seed Alpha')],
        },
        {
          type: 'CONNECTIONS',
          questions: [draft('Swift Badger'), sequence('Seed Alpha')],
        },
      ]),
    ).toEqual([
      { codename: 'Seed Alpha', why: 'OUT_OF_PLACE', roundType: 'SEQUENCES' },
      { codename: 'Swift Badger', why: 'INCOMPLETE' },
    ]);
  });

  it('gives being out of place as the reason for a draft out of place', () => {
    expect(
      sessionLeavesOut([
        {
          type: 'CONNECTIONS',
          questions: [{ ...sequence('Seed Alpha'), playable: false }],
        },
      ]),
    ).toEqual([
      { codename: 'Seed Alpha', why: 'OUT_OF_PLACE', roundType: 'SEQUENCES' },
    ]);
  });

  it('names a wall not Ready yet', () => {
    expect(
      sessionLeavesOut([
        {
          type: 'WALL',
          questions: [
            {
              codename: 'Brave Otter',
              roundType: 'WALL',
              playable: false,
            },
          ],
        },
      ]),
    ).toEqual([{ codename: 'Brave Otter', why: 'INCOMPLETE' }]);
  });

  it('names nothing when the session takes everything', () => {
    expect(
      sessionLeavesOut([
        { type: 'CONNECTIONS', questions: [ready('Calm Yak')] },
      ]),
    ).toEqual([]);
  });
});

describe('a stored Snapshot', () => {
  const stored = {
    rounds: [{ type: 'CONNECTIONS', questions: [question('q1')] }],
  };

  it('reads as it was taken', () => {
    expect(snapshotSchema.parse(structuredClone(stored))).toEqual(stored);
  });

  it('is refused when a question is not one a session could have taken', () => {
    const holding = (changed: object) => ({
      rounds: [
        {
          type: 'CONNECTIONS',
          questions: [{ ...question('q1'), ...changed }],
        },
      ],
    });

    for (const changed of [
      { content: { ...complete, connection: '' } },
      { content: undefined },
      { roundType: 'WALL' },
      { id: undefined },
    ]) {
      expect(snapshotSchema.safeParse(holding(changed)).success).toBe(false);
    }
  });
});

describe('a Missing Vowels round in a snapshot', () => {
  it('is taken with its playable categories', () => {
    const category = {
      id: 'mv1',
      codename: 'Codename mv1',
      roundType: 'MISSING_VOWELS' as const,
      content: {
        category: 'Planets',
        phrases: [{ text: 'Mercury', puzzle: 'MRC RY' }],
        explanation: '',
      },
    };
    const unfinished = {
      ...category,
      id: 'mv2',
      content: { ...category.content, category: '' },
    };
    expect(
      takeSnapshot(
        [{ type: 'MISSING_VOWELS', questions: [category, unfinished] }],
        Math.random,
      ),
    ).toEqual({ rounds: [{ type: 'MISSING_VOWELS', questions: [category] }] });
  });
});

describe('a wall in a snapshot', () => {
  const group = (connection: string, ...clues: string[]) => ({
    clues: clues.map(text),
    connection,
    explanation: '',
  });
  const wall = {
    id: 'w1',
    codename: 'Codename w1',
    roundType: 'WALL' as const,
    content: {
      groups: [
        group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
        group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
        group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
        group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
      ],
    },
  };
  const first = () => 0;
  const tile = (group: number, clue: number) => ({ group, clue });

  it('is laid out as the session starts, shuffled by the randomness given', () => {
    const snapshot = takeSnapshot([{ type: 'WALL', questions: [wall] }], first);
    // Fisher–Yates always swapping with the first tile: worked out by hand,
    // the first ends up last and the rest move up one
    expect(snapshot.rounds[0]!.questions[0]).toEqual({
      ...wall,
      layout: [
        ...Array.from({ length: 15 }, (_, at) =>
          tile(Math.floor((at + 1) / 4), (at + 1) % 4),
        ),
        tile(0, 0),
      ],
    });
  });

  it('reads back as it was stored', () => {
    const snapshot = takeSnapshot([{ type: 'WALL', questions: [wall] }], first);
    expect(snapshotSchema.parse(structuredClone(snapshot))).toEqual(snapshot);
  });

  it('is refused stored without every tile once', () => {
    const layout = Array.from({ length: 16 }, () => tile(0, 0));
    const stored = {
      rounds: [{ type: 'WALL', questions: [{ ...wall, layout }] }],
    };
    expect(snapshotSchema.safeParse(stored).success).toBe(false);
    const without = { rounds: [{ type: 'WALL', questions: [wall] }] };
    expect(snapshotSchema.safeParse(without).success).toBe(false);
  });
});
