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
    {
      type: 'CONNECTIONS',
      questions: [
        {
          id: 'q3',
          codename: 'Brave Heron',
          roundType: 'CONNECTIONS',
          content: {
            clues: [text('Oak'), text('Ash'), text('Elm'), text('Yew')],
            connection: 'Trees of three letters',
            explanation: '',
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

const publicViewAfter = (...actions: HostAction[]) =>
  publicView(
    snapshot,
    reduce(
      snapshot,
      { ...CUSTOM_DEFAULT_SETTINGS, competition: 'COMPETITIVE' },
      teams,
      actions.map((action, index) => ({ action, at: 0, sequence: index + 1 })),
    ),
  );

/** What the audience sees of a Connections question, as every one here is. */
const viewAfter = (...actions: HostAction[]) =>
  publicViewAfter(...actions) as Extract<
    PublicView,
    { roundType: 'CONNECTIONS' }
  >;

/** Everything the view holds, however deep, as one string to search. */
const everything = (value: unknown) => JSON.stringify(value);

const revealClue: HostAction = { type: 'REVEAL_CLUE' };
const revealConnection: HostAction = { type: 'REVEAL_CONNECTION' };

describe('publicView', () => {
  it('shows where play is, and nothing of a question not yet started', () => {
    const view = viewAfter();

    expect(view).toEqual({
      finished: false,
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

  it('follows play across rounds and back, showing again only what was out', () => {
    const skip: HostAction = { type: 'SKIP_QUESTION' };
    const next: HostAction = { type: 'NEXT_QUESTION' };

    const ahead = viewAfter(revealClue, revealClue, skip, next, revealClue);
    expect(ahead).toMatchObject({
      round: 1,
      question: 0,
      questionsInRound: 1,
      clues: [text('Oak')],
    });
    expect(everything(ahead)).not.toContain('Mercury');
    expect(everything(ahead)).not.toContain('SKIPPED');

    const back = viewAfter(revealClue, revealClue, skip, next, revealClue, {
      type: 'GO_TO_QUESTION',
      round: 0,
      question: 0,
    });
    expect(back).toMatchObject({
      round: 0,
      question: 0,
      clues: [text('Mercury'), text('Venus')],
      connection: null,
    });
    for (const hidden of ['Earth', 'Rocky', 'Oak']) {
      expect(everything(back)).not.toContain(hidden);
    }
  });

  it('shows only the final scoreboard once finished', () => {
    expect(
      publicViewAfter(
        revealClue,
        { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: true },
        { type: 'START_TIMER' },
        { type: 'FINISH' },
      ),
    ).toEqual({
      finished: true,
      scoreboard: [
        { name: 'Owls', score: 0 },
        { name: 'Larks', score: 5 },
      ],
    });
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
    expect(
      viewAfter(...decided, { type: 'UNDO', decision: 3 }).scoreboard,
    ).toEqual([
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

describe("a Sequence's public view", () => {
  const sequences: Snapshot = {
    rounds: [
      {
        type: 'SEQUENCES',
        questions: [
          {
            id: 's1',
            codename: 'Frosty Toucan',
            roundType: 'SEQUENCES',
            content: {
              clues: [text('Mercury'), text('Venus'), text('Earth')],
              fourthItem: text('Mars'),
              rule: 'Planets in order from the Sun',
              explanation: 'Accept the Red Planet',
            },
          },
        ],
      },
    ],
  };

  const sequenceAfter = (...actions: HostAction[]) =>
    publicView(
      sequences,
      reduce(
        sequences,
        CUSTOM_DEFAULT_SETTINGS,
        teams.slice(0, 1),
        actions.map((action, index) => ({
          action,
          at: 0,
          sequence: index + 1,
        })),
      ),
    ) as Extract<PublicView, { roundType: 'SEQUENCES' }>;

  const revealAnswer: HostAction = { type: 'REVEAL_ANSWER' };

  it('shows nothing of a Sequence not yet started', () => {
    const view = sequenceAfter();

    expect(view).toEqual({
      finished: false,
      round: 0,
      roundType: 'SEQUENCES',
      question: 0,
      questionsInRound: 1,
      clues: [],
      fourthItem: null,
      rule: null,
      scoreboard: [{ name: 'Owls', score: 0 }],
      timer: null,
    });
    for (const hidden of ['Mercury', 'Venus', 'Earth', 'Mars', 'Planets']) {
      expect(everything(view)).not.toContain(hidden);
    }
  });

  it('holds the revealed clues, but never the 4th item or rule before the answer is out', () => {
    const view = sequenceAfter(revealClue, revealClue, revealClue);

    expect(view.clues).toEqual([text('Mercury'), text('Venus'), text('Earth')]);
    expect(view.fourthItem).toBeNull();
    expect(view.rule).toBeNull();
    expect(everything(view)).not.toContain('Mars');
    expect(everything(view)).not.toContain('Planets');
  });

  it('holds the 4th item and rule together once revealed, and not once hidden again', () => {
    const view = sequenceAfter(revealClue, revealAnswer);

    expect(view.clues).toEqual([text('Mercury')]);
    expect(view.fourthItem).toEqual(text('Mars'));
    expect(view.rule).toBe('Planets in order from the Sun');

    const hidden = sequenceAfter(revealClue, revealAnswer, {
      type: 'HIDE_ANSWER',
    });
    expect(everything(hidden)).not.toContain('Mars');
    expect(everything(hidden)).not.toContain('Planets');
  });

  it('never holds the explanation or the codename, whatever is out', () => {
    const view = sequenceAfter(
      revealClue,
      revealClue,
      revealClue,
      revealAnswer,
    );

    expect(everything(view)).not.toContain('Red Planet');
    expect(everything(view)).not.toContain('Frosty');
    expect(everything(view)).not.toContain('s1');
  });
});

describe("a Missing Vowels category's public view", () => {
  const phrases = [
    { text: 'Mercury', puzzle: 'MRC RY' },
    { text: 'Venus', puzzle: 'VN S' },
    { text: 'Jupiter', puzzle: 'JP TR' },
    { text: 'Saturn', puzzle: 'ST RN' },
  ];
  const missingVowels: Snapshot = {
    rounds: [
      {
        type: 'MISSING_VOWELS',
        questions: [
          {
            id: 'mv1',
            codename: 'Frosty Toucan',
            roundType: 'MISSING_VOWELS',
            content: {
              category: 'Planets',
              phrases,
              explanation: 'Gas giants and rocky ones',
            },
          },
        ],
      },
    ],
  };

  const categoryAfter = (...actions: HostAction[]) =>
    publicView(
      missingVowels,
      reduce(
        missingVowels,
        CUSTOM_DEFAULT_SETTINGS,
        teams.slice(0, 1),
        actions.map((action, index) => ({
          action,
          at: 0,
          sequence: index + 1,
        })),
      ),
    ) as Extract<PublicView, { roundType: 'MISSING_VOWELS' }>;

  const nextPhrase: HostAction = { type: 'NEXT_PHRASE' };
  const revealPhrase: HostAction = { type: 'REVEAL_PHRASE' };

  const noneOf = (view: PublicView, texts: string[]) => {
    for (const hidden of texts) expect(everything(view)).not.toContain(hidden);
  };

  it('shows only the category as it opens, and how many phrases it has', () => {
    const view = categoryAfter();

    expect(view).toEqual({
      finished: false,
      round: 0,
      roundType: 'MISSING_VOWELS',
      question: 0,
      questionsInRound: 1,
      category: 'Planets',
      phraseCount: 4,
      current: null,
      scoreboard: [{ name: 'Owls', score: 0 }],
      timer: null,
    });
    noneOf(
      view,
      phrases.flatMap(({ text, puzzle }) => [text, puzzle]),
    );
  });

  it('holds the current puzzle and which it is, but never its phrase until revealed, or a future puzzle', () => {
    const view = categoryAfter(nextPhrase, nextPhrase);

    expect(view.current).toEqual({ number: 2, puzzle: 'VN S', phrase: null });
    noneOf(view, ['Venus', 'JP TR', 'Jupiter', 'ST RN', 'Saturn']);
  });

  it('holds the phrase once revealed, and not once hidden again', () => {
    expect(categoryAfter(nextPhrase, revealPhrase).current).toEqual({
      number: 1,
      puzzle: 'MRC RY',
      phrase: 'Mercury',
    });
    const hidden = categoryAfter(nextPhrase, revealPhrase, {
      type: 'HIDE_PHRASE',
    });
    expect(hidden.current?.phrase).toBeNull();
    noneOf(hidden, ['Mercury']);
  });

  it('never holds an earlier puzzle or phrase once play moves on', () => {
    const view = categoryAfter(nextPhrase, revealPhrase, nextPhrase);

    expect(view.current).toEqual({ number: 2, puzzle: 'VN S', phrase: null });
    noneOf(view, ['MRC RY', 'Mercury', 'Venus', 'JP TR', 'ST RN']);
  });

  it('never holds the explanation or the codename, whatever is out', () => {
    const view = categoryAfter(
      nextPhrase,
      nextPhrase,
      nextPhrase,
      nextPhrase,
      revealPhrase,
    );

    expect(view.current).toEqual({
      number: 4,
      puzzle: 'ST RN',
      phrase: 'Saturn',
    });
    noneOf(view, ['Gas giants', 'Frosty', 'mv1']);
  });
});

describe("a Connecting Wall's public view", () => {
  const group = (connection: string, ...clues: string[]) => ({
    clues: clues.map(text),
    connection,
    explanation: `Explaining ${connection}`,
  });
  const groups = [
    group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
    group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
    group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
    group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
  ];
  const clueTexts = groups.flatMap(({ clues }) =>
    clues.map(({ text }) => text),
  );
  // Column by column: each row of the wall holds one clue of every group
  const layout = Array.from({ length: 16 }, (_, place) => ({
    group: place % 4,
    clue: Math.floor(place / 4),
  }));
  const wallSnapshot: Snapshot = {
    rounds: [
      {
        type: 'WALL',
        questions: [
          {
            id: 'w1',
            codename: 'Frosty Toucan',
            roundType: 'WALL',
            content: { groups },
            layout,
          },
        ],
      },
    ],
  };

  const wallAfter = (...actions: HostAction[]) =>
    publicView(
      wallSnapshot,
      reduce(
        wallSnapshot,
        { ...CUSTOM_DEFAULT_SETTINGS, competition: 'COMPETITIVE' },
        teams,
        actions.map((action, index) => ({
          action,
          at: 0,
          sequence: index + 1,
        })),
      ),
    ) as Extract<PublicView, { roundType: 'WALL' }>;

  const larksPlay: HostAction = { type: 'CHOOSE_WALL_TEAM', teamId: 't-larks' };
  const showWall: HostAction = { type: 'SHOW_WALL' };
  const select = (tile: number): HostAction => ({ type: 'SELECT_TILE', tile });
  /** A group's tiles, by their places on this wall. */
  const groupAt = (group: number) =>
    [group, group + 4, group + 8, group + 12].map(select);

  const noneOf = (view: PublicView, texts: string[]) => {
    for (const hidden of texts) expect(everything(view)).not.toContain(hidden);
  };

  it('shows only that a wall is next, and who plays it once chosen', () => {
    const view = wallAfter();
    expect(view).toEqual({
      finished: false,
      round: 0,
      roundType: 'WALL',
      question: 0,
      questionsInRound: 1,
      team: null,
      shown: false,
      groups: [],
      tiles: [],
      failedAttempts: 0,
      lives: null,
      frozen: null,
      scoreboard: [
        { name: 'Owls', score: 0 },
        { name: 'Larks', score: 0 },
      ],
      timer: null,
    });
    noneOf(view, [...clueTexts, ...groups.map((g) => g.connection)]);
    expect(wallAfter(larksPlay).team).toBe('Larks');
    noneOf(wallAfter(larksPlay), ['t-larks', ...clueTexts]);
  });

  it('shows the tiles in their places once shown, with what is selected', () => {
    const view = wallAfter(larksPlay, showWall, select(5), select(2));
    expect(view.tiles).toEqual(
      layout.map(({ group, clue }, place) => ({
        tile: place,
        text: groups[group]!.clues[clue]!.text,
        selected: place === 5 || place === 2,
      })),
    );
  });

  it('never says which group an unsolved tile is in', () => {
    const view = wallAfter(larksPlay, showWall, ...groupAt(2), select(1));
    // Each tile left holds only its place, its text and whether it's selected,
    // and they follow the wall's places, not the groups
    expect(view.tiles.map(({ tile }) => tile)).toEqual([
      0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15,
    ]);
    for (const tile of view.tiles) {
      expect(Object.keys(tile).sort()).toEqual(['selected', 'text', 'tile']);
    }
    expect(everything(view.tiles)).not.toContain('group');
    expect(everything(view.tiles)).not.toContain('clue');
  });

  it('lays out each group found as a row, in the order found, with its clues', () => {
    const view = wallAfter(larksPlay, showWall, ...groupAt(2), ...groupAt(0));
    expect(view.groups).toEqual([
      {
        found: true,
        clues: [2, 6, 10, 14].map((tile, clue) => ({
          tile,
          text: groups[2]!.clues[clue]!.text,
        })),
        connection: null,
      },
      {
        found: true,
        clues: [0, 4, 8, 12].map((tile, clue) => ({
          tile,
          text: groups[0]!.clues[clue]!.text,
        })),
        connection: null,
      },
    ]);
    expect(view.tiles).toHaveLength(8);
    noneOf(view, ['Fruit anagrams', 'Rivers', 'Explaining']);
  });

  it('shows the rest once the solution is shown, marked not found', () => {
    const view = wallAfter(larksPlay, showWall, ...groupAt(1), {
      type: 'SHOW_SOLUTION',
    });
    expect(view.groups.map(({ found }) => found)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(view.groups[1]!.clues.map(({ text }) => text)).toEqual(
      groups[0]!.clues.map(({ text }) => text),
    );
    expect(view.tiles).toEqual([]);
  });

  it('holds each connection only once judged, which reveals it, and never an explanation', () => {
    const solved = [
      larksPlay,
      showWall,
      ...groupAt(3),
      ...groupAt(1),
      ...groupAt(0),
    ];
    const view = wallAfter(...solved, {
      type: 'JUDGE_CONNECTION',
      teamId: 't-larks',
      group: 3,
      correct: false,
    });
    expect(view.groups.map(({ connection }) => connection)).toEqual([
      'Cheeses',
      null,
      null,
      null,
    ]);
    noneOf(view, [
      'Kings',
      'Rivers',
      'Fruit anagrams',
      'Explaining',
      'Frosty',
      'w1',
    ]);
  });

  it('shows the failed attempts, lives and why play stopped', () => {
    const view = publicView(
      wallSnapshot,
      reduce(
        wallSnapshot,
        {
          ...CUSTOM_DEFAULT_SETTINGS,
          competition: 'COMPETITIVE',
          wallMistakes: 'THREE_LIVES',
        },
        teams,
        [
          larksPlay,
          showWall,
          ...groupAt(0),
          ...groupAt(1),
          ...[2, 3, 6, 7].map(select),
        ].map((action, index) => ({ action, at: 0, sequence: index + 1 })),
      ),
    ) as Extract<PublicView, { roundType: 'WALL' }>;
    expect(view).toMatchObject({ failedAttempts: 1, lives: 2, frozen: null });
  });
});
