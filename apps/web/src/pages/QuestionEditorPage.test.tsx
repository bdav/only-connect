import { StrictMode } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QuestionEditorPage from './QuestionEditorPage';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  questions: {
    get: { useQuery: vi.fn() },
    save: { useMutation: vi.fn() },
    convert: { useMutation: vi.fn() },
    gamesHolding: { useQuery: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const saveQuestion = vi.fn();
const convertQuestion = vi.fn();
const setQuestionData = vi.fn();
const cancelQuestion = vi.fn();

const missingVowels = (content: object) => ({
  isPending: false,
  isError: false,
  data: {
    id: 'q-1',
    codename: 'Brave Otter',
    roundType: 'MISSING_VOWELS',
    difficulty: null,
    playable: false,
    content: {
      category: '',
      phrases: [{ text: '', puzzle: '' }],
      explanation: '',
      ...content,
    },
  },
});

beforeEach(() => {
  // Advancing by itself too, as userEvent waits on real time between steps
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  saveQuestion.mockResolvedValue({ playable: false });
  trpc.useUtils.mockReturnValue({
    questions: {
      get: { setData: setQuestionData, cancel: cancelQuestion },
      list: { invalidate: vi.fn() },
      gamesHolding: { invalidate: vi.fn() },
    },
    games: { list: { invalidate: vi.fn() }, get: { invalidate: vi.fn() } },
  });
  trpc.questions.get.useQuery.mockReturnValue(missingVowels({}));
  trpc.questions.save.useMutation.mockReturnValue({
    mutateAsync: saveQuestion,
  });
  trpc.questions.convert.useMutation.mockReturnValue({
    mutateAsync: convertQuestion,
  });
  trpc.questions.gamesHolding.useQuery.mockReturnValue({
    isPending: false,
    data: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Renders the page again, as news from the server does. */
let renderAgain: () => void;

function renderEditor() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const page = () => (
    <StrictMode>
      <MemoryRouter initialEntries={['/questions/q-1']}>
        <Routes>
          <Route
            path="/questions/:questionId"
            element={<QuestionEditorPage />}
          />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );
  const { rerender } = render(page());
  renderAgain = () => rerender(page());
  return user;
}

/** Waits out autosave's delay, letting the save it starts settle. */
async function autosave() {
  await act(() => vi.advanceTimersByTimeAsync(800));
}

/** Randomness drawing these numbers in turn, then the last one again. */
function randomDraws(...numbers: number[]) {
  let next = 0;
  vi.spyOn(Math, 'random').mockImplementation(
    () => numbers[Math.min(next++, numbers.length - 1)]!,
  );
}

const phrase = (number: number) =>
  screen.getByRole('textbox', { name: `Phrase ${number}` });
const puzzle = (number: number) =>
  screen.getByRole('textbox', { name: `Phrase ${number} Puzzle` });

it('keeps the question open, edits and all, when reading it again fails', async () => {
  const user = renderEditor();
  await user.type(
    screen.getByRole('textbox', { name: 'Category' }),
    'Board games',
  );

  trpc.questions.get.useQuery.mockReturnValue({
    ...missingVowels({}),
    isError: true,
  });
  renderAgain();

  expect(screen.getByRole('textbox', { name: 'Category' })).toHaveValue(
    'Board games',
  );
});

describe('writing a Missing Vowels question', () => {
  it('generates a puzzle for each phrase as it is typed, and saves both', async () => {
    randomDraws(0.999);
    const user = renderEditor();

    await user.type(
      screen.getByRole('textbox', { name: 'Category' }),
      'Board games',
    );
    await user.type(phrase(1), 'Snakes and ladders');
    await autosave();

    expect(puzzle(1)).toHaveValue('SNKSN DLDDR S');
    expect(saveQuestion).toHaveBeenLastCalledWith({
      id: 'q-1',
      difficulty: null,
      content: {
        category: 'Board games',
        phrases: [{ text: 'Snakes and ladders', puzzle: 'SNKSN DLDDR S' }],
        explanation: '',
      },
    });
  });

  it('keeps the spacing while only vowels and spaces are typed', async () => {
    randomDraws(0);
    const user = renderEditor();

    await user.type(phrase(1), 'Mnply');
    randomDraws(0.999);
    await user.keyboard('{Home}{ArrowRight}o{ArrowRight}o{End} ');

    expect(phrase(1)).toHaveValue('Monoply ');
    expect(puzzle(1)).toHaveValue('M N P L Y');
  });

  it('regenerates the spacing of one puzzle when asked', async () => {
    trpc.questions.get.useQuery.mockReturnValue(
      missingVowels({
        phrases: [
          { text: 'Monopoly', puzzle: 'MNPLY' },
          { text: 'Cluedo', puzzle: 'CLD' },
        ],
      }),
    );
    randomDraws(0);
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Regenerate phrase 1 puzzle' }),
    );

    expect(puzzle(1)).toHaveValue('M N P L Y');
    expect(puzzle(2)).toHaveValue('CLD');
  });

  it('takes a puzzle edited by hand, in capitals', async () => {
    trpc.questions.get.useQuery.mockReturnValue(
      missingVowels({ phrases: [{ text: 'Monopoly', puzzle: 'MNPLY' }] }),
    );
    const user = renderEditor();

    await user.clear(puzzle(1));
    await user.type(puzzle(1), 'mnp ly');
    await autosave();

    expect(puzzle(1)).toHaveValue('MNP LY');
    expect(puzzle(1)).not.toHaveAttribute('aria-invalid', 'true');
    expect(saveQuestion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          phrases: [{ text: 'Monopoly', puzzle: 'MNP LY' }],
        }),
      }),
    );
  });

  it('keeps the caret where a hand edit is typed', async () => {
    trpc.questions.get.useQuery.mockReturnValue(
      missingVowels({ phrases: [{ text: 'Monopoly', puzzle: 'MN PLY' }] }),
    );
    const user = renderEditor();

    await user.click(puzzle(1));
    await user.keyboard('{Home}ab');

    expect(puzzle(1)).toHaveValue('ABMN PLY');
  });

  it('says when a phrase has no letters left for a puzzle', async () => {
    const user = renderEditor();

    await user.type(phrase(1), 'Aeiou');

    expect(phrase(1)).toHaveAccessibleDescription(
      expect.stringContaining('No letters are left once its vowels are out'),
    );
  });

  it.each([
    ['changes', 'MNPLX', "Those aren't the phrase's letters"],
    ['drops', 'MNP L', "It's missing letters"],
    ['reorders', 'NMP LY', 'Its letters are out of order'],
  ])(
    'explains why a hand edit that %s letters is wrong',
    async (_, edited, why) => {
      trpc.questions.get.useQuery.mockReturnValue(
        missingVowels({ phrases: [{ text: 'Monopoly', puzzle: 'MNPLY' }] }),
      );
      const user = renderEditor();

      await user.clear(puzzle(1));
      await user.type(puzzle(1), edited);

      expect(puzzle(1)).toHaveAttribute('aria-invalid', 'true');
      expect(puzzle(1)).toHaveAccessibleDescription(
        expect.stringContaining(why),
      );
      expect(puzzle(1)).toHaveAccessibleDescription(
        expect.stringContaining('it must read MNPLY'),
      );
    },
  );

  it('adds and removes phrases', async () => {
    randomDraws(0.999);
    const user = renderEditor();

    await user.type(phrase(1), 'Monopoly');
    await user.click(screen.getByRole('button', { name: 'Add a phrase' }));
    await user.type(phrase(2), 'Cluedo');
    await user.click(screen.getByRole('button', { name: 'Remove phrase 1' }));
    await autosave();

    expect(phrase(1)).toHaveValue('Cluedo');
    expect(
      screen.queryByRole('textbox', { name: 'Phrase 2' }),
    ).not.toBeInTheDocument();
    expect(saveQuestion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          phrases: [{ text: 'Cluedo', puzzle: 'CLD' }],
        }),
      }),
    );
  });

  it('moves focus to Add a phrase after each removal', async () => {
    trpc.questions.get.useQuery.mockReturnValue(
      missingVowels({
        phrases: [
          { text: 'Monopoly', puzzle: 'MNPLY' },
          { text: 'Cluedo', puzzle: 'CLD' },
          { text: 'Risk', puzzle: 'RSK' },
        ],
      }),
    );
    const user = renderEditor();
    const add = screen.getByRole('button', { name: 'Add a phrase' });

    await user.click(screen.getByRole('button', { name: 'Remove phrase 3' }));
    expect(add).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Remove phrase 2' }));
    expect(add).toHaveFocus();
  });

  it('previews the category and each puzzle as the audience will see them, never the phrase', async () => {
    trpc.questions.get.useQuery.mockReturnValue(
      missingVowels({
        category: 'Board games',
        phrases: [
          { text: 'Monopoly', puzzle: 'MN PLY' },
          { text: 'Cluedo', puzzle: 'C LD' },
        ],
      }),
    );
    const user = renderEditor();
    const preview = screen.getByRole('region', {
      name: 'As the audience will see it',
    });

    expect(within(preview).getByText('Board games')).toBeInTheDocument();
    expect(within(preview).getByText('MN PLY')).toBeInTheDocument();
    expect(within(preview).getByText('Phrase 1 of 2')).toBeInTheDocument();
    expect(preview).not.toHaveTextContent('Monopoly');

    await user.click(
      within(preview).getByRole('button', { name: 'Next phrase' }),
    );

    expect(within(preview).getByText('C LD')).toBeInTheDocument();
    expect(within(preview).getByText('Phrase 2 of 2')).toBeInTheDocument();
  });
});

const wallGroup = (connection: string, ...clues: string[]) => ({
  clues: clues.map((text) => ({ kind: 'text', text })),
  connection,
  explanation: '',
});
const emptyGroup = wallGroup('', '', '', '', '');
const completeWall = [
  wallGroup('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
  wallGroup('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
  wallGroup('Anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
  wallGroup('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
];

function openWall(groups: object[]) {
  trpc.questions.get.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      id: 'q-1',
      codename: 'Brave Otter',
      roundType: 'WALL',
      difficulty: null,
      playable: false,
      content: { groups },
    },
  });
  return renderEditor();
}

const group = (number: number) =>
  within(screen.getByRole('group', { name: `Group ${number}` }));
const wallClue = (groupNumber: number, number: number) =>
  group(groupNumber).getByRole('textbox', {
    name: `Group ${groupNumber}, clue ${number}`,
  });

describe('writing a Connecting Wall', () => {
  it('writes it group by group, each with its clues, connection and explanation, and saves it', async () => {
    const user = openWall([emptyGroup, emptyGroup, emptyGroup, emptyGroup]);

    await user.type(wallClue(2, 1), 'John');
    await user.type(wallClue(2, 4), 'Alfred');
    await user.type(
      group(2).getByRole('textbox', { name: 'Connection' }),
      'Kings',
    );
    await user.type(
      group(2).getByRole('textbox', { name: 'Explanation (optional)' }),
      'Of England',
    );
    await user.type(wallClue(4, 3), 'Feta');
    await autosave();

    expect(saveQuestion).toHaveBeenLastCalledWith({
      id: 'q-1',
      difficulty: null,
      content: {
        groups: [
          emptyGroup,
          {
            ...wallGroup('Kings', 'John', '', '', 'Alfred'),
            explanation: 'Of England',
          },
          emptyGroup,
          wallGroup('', '', '', 'Feta', ''),
        ],
      },
    });
  });

  it("has no explanation for the whole wall, only each group's", () => {
    openWall(completeWall);

    expect(
      screen.getAllByRole('textbox', { name: /^Explanation/ }),
    ).toHaveLength(4);
  });

  it('says which clue another is the same as, as neither can be played', async () => {
    const user = openWall(completeWall);

    await user.clear(wallClue(4, 4));
    await user.type(wallClue(4, 4), 'tyne ');

    expect(wallClue(4, 4)).toHaveAttribute('aria-invalid', 'true');
    expect(wallClue(4, 4)).toHaveAccessibleDescription(
      expect.stringContaining('the same as group 1, clue 4'),
    );
    expect(wallClue(1, 4)).toHaveAccessibleDescription(
      expect.stringContaining('the same as group 4, clue 4'),
    );
    expect(wallClue(1, 1)).not.toHaveAttribute('aria-invalid');
  });

  it('says so too when the two only differ by a space nobody could see', () => {
    openWall([
      wallGroup('Cities', 'New York', 'Paris', 'Rome', 'Oslo'),
      wallGroup('States', 'New\u00a0 York', 'Ohio', 'Utah', 'Iowa'),
      ...completeWall.slice(2),
    ]);

    expect(wallClue(2, 1)).toHaveAccessibleDescription(
      expect.stringContaining('the same as group 1, clue 1'),
    );
  });
});

describe("a wall's preview", () => {
  const preview = () =>
    within(screen.getByRole('region', { name: 'Play the wall' }));
  /** The tiles still to be grouped, row by row. */
  const tiles = () =>
    within(preview().getByRole('group', { name: 'Clues to group' }))
      .getAllByRole('button')
      .map((tile) => tile.textContent);
  const tile = (text: string) => preview().getByRole('button', { name: text });
  async function pick(user: ReturnType<typeof openWall>, ...texts: string[]) {
    for (const text of texts) await user.click(tile(text));
  }
  /** A group found, by its place in the order they were. */
  const found = (number: number) =>
    preview().getByRole('group', { name: `Group ${number}` });
  const cluesFound = (number: number) =>
    within(found(number))
      .getAllByRole('listitem')
      .map((clue) => clue.textContent);
  const reveal = (number: number) =>
    within(found(number)).getByRole('button', { name: /^Reveal connection/ });
  const expectNoConnections = (connections: RegExp) =>
    expect(
      screen.getByRole('region', { name: 'Play the wall' }),
    ).not.toHaveTextContent(connections);

  /** Whether the author's device asks for reduced motion. */
  function reducedMotion(reduce: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
    }));
  }

  beforeEach(() => {
    // The highest draws leave the wall in the order it was written
    randomDraws(0.999);
    reducedMotion(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('waits until the wall is Ready', async () => {
    const user = openWall([
      ...completeWall.slice(0, 3),
      wallGroup('Cheeses', 'Brie', 'Edam', 'Feta', ''),
    ]);
    expect(preview().queryAllByRole('button')).toHaveLength(0);

    await user.type(wallClue(4, 4), 'Gouda');

    expect(tiles()).toHaveLength(16);
  });

  it('shuffles the 16 clues, and again when asked', async () => {
    randomDraws(0);
    const user = openWall(completeWall);

    // The lowest draws move the first clue to the end
    expect(tiles().slice(0, 4)).toEqual(['Severn', 'Thames', 'Tyne', 'John']);
    expect(tiles()[15]).toBe('Trent');

    randomDraws(0.999);
    await user.click(preview().getByRole('button', { name: 'Reshuffle' }));

    expect(tiles().slice(0, 4)).toEqual(['Trent', 'Severn', 'Thames', 'Tyne']);
  });

  it('locks right groups together in the order found, keeping their connections back', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Alfred', 'John', 'Harold', 'Stephen');
    await pick(user, 'Trent', 'Severn', 'Thames', 'Tyne');

    expect(cluesFound(1)).toEqual(['John', 'Stephen', 'Harold', 'Alfred']);
    expect(cluesFound(2)).toEqual(['Trent', 'Severn', 'Thames', 'Tyne']);
    expect(tiles()).toHaveLength(8);
    expect(tiles()).not.toContain('John');
    expectNoConnections(/Kings|Rivers/);
    expect(
      preview().queryByRole('button', { name: /^Reveal connection/ }),
    ).not.toBeInTheDocument();
  });

  it('clears a wrong selection, saying so and locking nothing', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Trent', 'Severn', 'Thames');
    expect(tile('Trent')).toHaveAttribute('aria-pressed', 'true');
    await pick(user, 'John');

    expect(tiles()).toHaveLength(16);
    for (const text of ['Trent', 'Severn', 'Thames', 'John']) {
      expect(tile(text)).toHaveAttribute('aria-pressed', 'false');
    }
    expect(preview().getByRole('status')).toHaveTextContent('Not a group');
  });

  it('lets go of a clue pressed again', async () => {
    const user = openWall(completeWall);

    await pick(user, 'John', 'John', 'Trent', 'Severn', 'Thames', 'Tyne');

    expect(cluesFound(1)).toContain('Trent');
  });

  it('fills in the last group once three are found, then leaves each connection to guess', async () => {
    const user = openWall([
      completeWall[0]!,
      { ...completeWall[1]!, explanation: 'All before 1216' },
      ...completeWall.slice(2),
    ]);

    await pick(user, 'John', 'Stephen', 'Harold', 'Alfred');
    expect(tile('Trent')).toHaveFocus();
    await pick(user, 'Brie', 'Edam', 'Feta', 'Gouda');
    await pick(user, 'Trent', 'Severn', 'Thames', 'Tyne');

    expect(cluesFound(4)).toEqual(['Lump', 'Cheap', 'Melon', 'Mile']);
    expect(
      preview().queryByRole('group', { name: 'Clues to group' }),
    ).not.toBeInTheDocument();
    expectNoConnections(/Kings|Cheeses|Rivers|Anagrams/);
    expect(reveal(1)).toHaveFocus();

    await user.click(reveal(1));

    expect(found(1)).toHaveTextContent('Kings');
    expect(found(1)).toHaveTextContent('All before 1216');
    expectNoConnections(/Cheeses|Rivers|Anagrams/);
  });

  it('moves focus to a connection as it is revealed', async () => {
    const user = openWall(completeWall);
    await user.click(preview().getByRole('button', { name: 'Show solution' }));

    await user.click(reveal(3));

    expect(document.activeElement).toHaveTextContent('Anagrams');
  });

  it('shows the groups when asked for the solution, with their connections still to guess', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Brie', 'Edam', 'Feta', 'Gouda');
    await user.click(preview().getByRole('button', { name: 'Show solution' }));

    expect(cluesFound(1)).toContain('Brie');
    expectNoConnections(/Kings|Cheeses|Rivers|Anagrams/);

    for (const number of [1, 2, 3, 4]) await user.click(reveal(number));

    expect(found(1)).toHaveTextContent('Cheeses');
    expect(found(2)).toHaveTextContent('Rivers');
    expect(found(3)).toHaveTextContent('Kings');
    expect(found(4)).toHaveTextContent('Anagrams');
  });

  it('starts again when reshuffled, with the connections hidden', async () => {
    const user = openWall(completeWall);
    const solve = () =>
      user.click(preview().getByRole('button', { name: 'Show solution' }));

    await solve();
    await user.click(reveal(1));
    await user.click(preview().getByRole('button', { name: 'Reshuffle' }));
    expect(tiles()).toHaveLength(16);

    await solve();
    expect(reveal(1)).toBeInTheDocument();
  });

  describe('as tiles move', () => {
    /** Each slide started: the tile's text, and where it starts from. */
    let slides: { text: string | null; from: unknown }[];
    /** What had focus as the first of them started. */
    let focusedAsTheyStart: string | null;
    /** Waits out the moment before tiles start to slide. */
    const nextFrame = () => act(() => vi.advanceTimersByTimeAsync(20));

    // jsdom lays nothing out, so tiles are 100px squares, 4 to a row, in the
    // order they come on the page
    beforeEach(() => {
      slides = [];
      focusedAsTheyStart = null;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          const at = [...document.querySelectorAll('[data-tile]')].indexOf(
            this,
          );
          return new DOMRect(
            (at % 4) * 100,
            Math.floor(at / 4) * 100,
            100,
            100,
          );
        },
      );
      Element.prototype.animate = function (this: Element, keyframes) {
        if (slides.length === 0) {
          focusedAsTheyStart = document.activeElement!.textContent;
        }
        slides.push({
          text: this.textContent,
          from: (keyframes as Keyframe[])[0]!.transform,
        });
        return { cancel: () => {} } as Animation;
      };
    });
    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'animate');
    });

    it('slides a found group up from where it was, and the rest into the gaps', async () => {
      const user = openWall(completeWall);

      await pick(user, 'John', 'Stephen', 'Harold');
      await nextFrame();
      expect(slides).toEqual([]);
      await pick(user, 'Alfred');
      await nextFrame();

      // The second row and the first change places; the others stay put
      expect(slides).toEqual([
        ...['John', 'Stephen', 'Harold', 'Alfred'].map((text) => ({
          text,
          from: 'translate(0px, 100px)',
        })),
        ...['Trent', 'Severn', 'Thames', 'Tyne'].map((text) => ({
          text,
          from: 'translate(0px, -100px)',
        })),
      ]);
    });

    it('moves focus first, so the page scrolls to where the clue ends up', async () => {
      const user = openWall(completeWall);

      await pick(user, 'John', 'Stephen', 'Harold', 'Alfred');
      await nextFrame();

      expect(focusedAsTheyStart).toBe('Trent');
    });

    it('slides them for the solution too, but not as a connection is revealed', async () => {
      randomDraws(0);
      const user = openWall(completeWall);

      await user.click(
        preview().getByRole('button', { name: 'Show solution' }),
      );
      await nextFrame();
      // Written first but shuffled last, it crosses the whole wall
      expect(slides).toContainEqual({
        text: 'Trent',
        from: 'translate(300px, 300px)',
      });

      slides = [];
      await user.click(reveal(1));
      await nextFrame();
      expect(slides).toEqual([]);
    });

    it('moves them at once with reduced motion, to the same places', async () => {
      reducedMotion(true);
      const user = openWall(completeWall);

      await pick(user, 'John', 'Stephen', 'Harold', 'Alfred');
      await nextFrame();

      expect(slides).toEqual([]);
      expect(cluesFound(1)).toEqual(['John', 'Stephen', 'Harold', 'Alfred']);
      expect(tiles().slice(0, 4)).toEqual([
        'Trent',
        'Severn',
        'Thames',
        'Tyne',
      ]);
      expect(tile('Trent')).toHaveFocus();
    });
  });

  it('saves nothing as it is played', async () => {
    const user = openWall(completeWall);
    await autosave();
    saveQuestion.mockClear();

    await pick(user, 'Trent', 'Severn', 'Thames', 'Tyne');
    await user.click(preview().getByRole('button', { name: 'Show solution' }));
    await user.click(reveal(1));
    await user.click(preview().getByRole('button', { name: 'Reshuffle' }));
    await autosave();

    expect(saveQuestion).not.toHaveBeenCalled();
  });
});

describe('writing a Connections question', () => {
  it('still edits its clues and connection, and saves them', async () => {
    trpc.questions.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'q-1',
        codename: 'Brave Otter',
        roundType: 'CONNECTIONS',
        difficulty: null,
        playable: false,
        content: {
          clues: Array.from({ length: 4 }, () => ({ kind: 'text', text: '' })),
          connection: '',
          explanation: '',
        },
      },
    });
    const user = renderEditor();

    await user.type(
      screen.getByRole('textbox', { name: 'Connection' }),
      'Rocky planets',
    );
    await autosave();

    expect(
      screen.queryByRole('textbox', { name: 'Category' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Reverse' }),
    ).not.toBeInTheDocument();
    expect(saveQuestion).toHaveBeenLastCalledWith({
      id: 'q-1',
      difficulty: null,
      content: expect.objectContaining({ connection: 'Rocky planets' }),
    });
  });
});

describe('writing a Sequence', () => {
  beforeEach(() => {
    trpc.questions.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'q-1',
        codename: 'Brave Otter',
        roundType: 'SEQUENCES',
        difficulty: null,
        playable: false,
        content: {
          clues: Array.from({ length: 3 }, () => ({ kind: 'text', text: '' })),
          fourthItem: { kind: 'text', text: '' },
          rule: '',
          explanation: '',
        },
      },
    });
  });

  it('writes its 3 clues, 4th item, rule and explanation, and saves them', async () => {
    const user = renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Clue 1' }), 'Mercury');
    await user.type(screen.getByRole('textbox', { name: 'Clue 2' }), 'Venus');
    await user.type(screen.getByRole('textbox', { name: 'Clue 3' }), 'Earth');
    await user.type(screen.getByRole('textbox', { name: '4th item' }), 'Mars');
    await user.type(
      screen.getByRole('textbox', { name: 'Rule' }),
      'Planets in order from the Sun',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Explanation/ }),
      'Accept the Red Planet',
    );
    await autosave();

    expect(saveQuestion).toHaveBeenLastCalledWith({
      id: 'q-1',
      difficulty: null,
      content: {
        clues: [
          { kind: 'text', text: 'Mercury' },
          { kind: 'text', text: 'Venus' },
          { kind: 'text', text: 'Earth' },
        ],
        fourthItem: { kind: 'text', text: 'Mars' },
        rule: 'Planets in order from the Sun',
        explanation: 'Accept the Red Planet',
      },
    });
  });

  it('says what makes it Ready', () => {
    renderEditor();

    expect(
      screen.getByText(
        'Sequences · Ready once it has 3 clues, a 4th item and a rule',
      ),
    ).toBeInTheDocument();
  });

  describe('once written', () => {
    const planets = {
      clues: [
        { kind: 'text', text: 'Mercury' },
        { kind: 'text', text: 'Venus' },
        { kind: 'text', text: 'Earth' },
      ],
      fourthItem: { kind: 'text', text: 'Mars' },
      rule: 'Planets in order from the Sun',
      explanation: '',
    };

    // jsdom lays nothing out: each place gets its own box in a row, for
    // dnd-kit to measure where an item can move to
    const realRect = Element.prototype.getBoundingClientRect;
    beforeEach(() => {
      trpc.questions.get.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: {
          id: 'q-1',
          codename: 'Brave Otter',
          roundType: 'SEQUENCES',
          difficulty: null,
          playable: true,
          content: planets,
        },
      });
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const place = Number(
          this.closest('[data-place]')?.getAttribute('data-place') ?? 0,
        );
        return DOMRect.fromRect({
          x: place * 120,
          y: 0,
          width: 100,
          height: 40,
        });
      };
    });
    afterEach(() => {
      Element.prototype.getBoundingClientRect = realRect;
    });

    it('moves any of its 4 items, saving whichever is last as the 4th item', async () => {
      const user = renderEditor();

      screen.getByRole('button', { name: 'Move 4th item' }).focus();
      await user.keyboard(' ');
      await user.keyboard('{ArrowLeft}');
      await user.keyboard(' ');
      await autosave();

      expect(screen.getByRole('textbox', { name: '4th item' })).toHaveValue(
        'Earth',
      );
      expect(saveQuestion).toHaveBeenLastCalledWith({
        id: 'q-1',
        difficulty: null,
        content: {
          ...planets,
          clues: [
            { kind: 'text', text: 'Mercury' },
            { kind: 'text', text: 'Venus' },
            { kind: 'text', text: 'Mars' },
          ],
          fourthItem: { kind: 'text', text: 'Earth' },
        },
      });
    });

    it('reverses all 4 items when asked, the 1st clue becoming the 4th item, and says so', async () => {
      const user = renderEditor();

      await user.click(screen.getByRole('button', { name: 'Reverse' }));
      await autosave();

      expect(
        ['Clue 1', 'Clue 2', 'Clue 3', '4th item'].map(
          (name) =>
            (screen.getByRole('textbox', { name }) as HTMLInputElement).value,
        ),
      ).toEqual(['Mars', 'Earth', 'Venus', 'Mercury']);
      expect(saveQuestion).toHaveBeenLastCalledWith({
        id: 'q-1',
        difficulty: null,
        content: {
          ...planets,
          clues: [
            { kind: 'text', text: 'Mars' },
            { kind: 'text', text: 'Earth' },
            { kind: 'text', text: 'Venus' },
          ],
          fourthItem: { kind: 'text', text: 'Mercury' },
        },
      });
      expect(
        screen.getByText('Reversed: Mars, Earth, Venus, then Mercury.'),
      ).toHaveAttribute('aria-live', 'polite');
    });

    it('empties what Reverse said once the row changes another way, so the next is heard', async () => {
      const user = renderEditor();
      await user.click(screen.getByRole('button', { name: 'Reverse' }));
      const said = screen.getByText(/^Reversed:/);

      screen.getByRole('button', { name: 'Move clue 1' }).focus();
      await user.keyboard(' ');
      await user.keyboard('{ArrowRight}');
      await user.keyboard(' ');

      expect(said).toBeEmptyDOMElement();
    });
  });
});

describe('converting between Connections and Sequences', () => {
  const clue = (text: string) => ({ kind: 'text', text });
  const asConnections = {
    id: 'q-1',
    codename: 'Brave Otter',
    roundType: 'CONNECTIONS',
    difficulty: 'HARD',
    playable: true,
    content: {
      clues: [clue('Mercury'), clue('Venus'), clue('Earth'), clue('Mars')],
      connection: 'Planets in order from the Sun',
      explanation: 'The rocky ones',
    },
  };
  const asSequence = {
    ...asConnections,
    roundType: 'SEQUENCES',
    content: {
      clues: [clue('Mercury'), clue('Venus'), clue('Earth')],
      fourthItem: clue('Mars'),
      rule: 'Planets in order from the Sun',
      explanation: 'The rocky ones',
    },
  };

  /** The question as the server holds it, which the editor's cache follows. */
  let cached: object;
  beforeEach(() => {
    cached = asConnections;
    trpc.questions.get.useQuery.mockImplementation(() => ({
      isPending: false,
      isError: false,
      data: cached,
    }));
    setQuestionData.mockImplementation((_input, update) => {
      cached = typeof update === 'function' ? update(cached) : update;
    });
    convertQuestion.mockResolvedValue(asSequence);
  });

  it('asks first, naming the games holding it, then shows the Sequence it is now', async () => {
    trpc.questions.gamesHolding.useQuery.mockReturnValue({
      isPending: false,
      data: [
        { id: 'g-1', name: 'Pub Quiz' },
        { id: 'g-2', name: 'Christmas Special' },
      ],
    });
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Change to a Sequence?',
    });
    expect(dialog).toHaveTextContent(
      "It's in Pub Quiz and Christmas Special, which won't be Ready until it's moved to a Sequences round.",
    );
    expect(dialog).toHaveTextContent(
      'Sessions already played keep their own copy.',
    );
    expect(convertQuestion).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    renderAgain();

    expect(convertQuestion).toHaveBeenCalledWith({
      id: 'q-1',
      from: 'CONNECTIONS',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '4th item' })).toHaveValue(
      'Mars',
    );
    expect(screen.getByRole('textbox', { name: 'Rule' })).toHaveValue(
      'Planets in order from the Sun',
    );
    expect(screen.getByRole('textbox', { name: /Explanation/ })).toHaveValue(
      'The rocky ones',
    );
    expect(
      screen.getByRole('button', { name: 'Change to Connections' }),
    ).toBeInTheDocument();
    // What it holds now is the server's, so there's nothing more to save
    await autosave();
    expect(saveQuestion).not.toHaveBeenCalled();
  });

  it('drops a reading of the question already under way, which would bring back its old type', async () => {
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );
    await user.click(screen.getByRole('button', { name: 'Change' }));

    expect(cancelQuestion).toHaveBeenCalledWith({ id: 'q-1' });
    const lastWrite = setQuestionData.mock.invocationCallOrder.at(-1)!;
    expect(cancelQuestion.mock.invocationCallOrder[0]).toBeLessThan(lastWrite);
    expect(setQuestionData).toHaveBeenLastCalledWith({ id: 'q-1' }, asSequence);
  });

  it('says when no game holds it', async () => {
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );

    expect(screen.getByRole('dialog')).toHaveTextContent(
      "It isn't in any game.",
    );
  });

  it("can't convert until it knows which games hold it, saying when it couldn't find out", async () => {
    trpc.questions.gamesHolding.useQuery.mockReturnValue({
      isPending: false,
      isError: true,
      data: undefined,
    });
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );

    expect(screen.getByRole('dialog')).toHaveTextContent(
      "Couldn't check which games it's in, so it can't be changed yet.",
    );
    expect(screen.getByRole('button', { name: 'Change' })).toBeDisabled();
  });

  it('saves the latest edit before converting', async () => {
    saveQuestion.mockResolvedValue({ playable: true });
    const user = renderEditor();

    await user.type(
      screen.getByRole('textbox', { name: /Explanation/ }),
      ', closest first',
    );
    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );
    await user.click(screen.getByRole('button', { name: 'Change' }));

    expect(saveQuestion).toHaveBeenCalledWith({
      id: 'q-1',
      difficulty: 'HARD',
      content: expect.objectContaining({
        explanation: 'The rocky ones, closest first',
      }),
    });
    expect(saveQuestion.mock.invocationCallOrder[0]).toBeLessThan(
      convertQuestion.mock.invocationCallOrder[0]!,
    );
  });

  it("doesn't convert when the latest edit can't be saved, and says so", async () => {
    saveQuestion.mockRejectedValue(new Error('offline'));
    const user = renderEditor();

    await user.type(screen.getByRole('textbox', { name: /Explanation/ }), '!');
    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );
    await user.click(screen.getByRole('button', { name: 'Change' }));

    expect(convertQuestion).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole('dialog')).getByRole('alert'),
    ).toHaveTextContent("Couldn't change it. Try again.");
  });

  it("doesn't change anything when cancelled", async () => {
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to a Sequence' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(convertQuestion).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Connection' }),
    ).toBeInTheDocument();
  });

  it('turns a Sequence back into Connections', async () => {
    cached = asSequence;
    convertQuestion.mockResolvedValue(asConnections);
    trpc.questions.gamesHolding.useQuery.mockReturnValue({
      isPending: false,
      data: [{ id: 'g-1', name: '' }],
    });
    const user = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Change to Connections' }),
    );
    expect(screen.getByRole('dialog')).toHaveTextContent(
      "It's in Untitled game, which won't be Ready until it's moved to a Connections round.",
    );
    await user.click(screen.getByRole('button', { name: 'Change' }));
    renderAgain();

    expect(screen.getByRole('textbox', { name: 'Clue 4' })).toHaveValue('Mars');
    expect(screen.getByRole('textbox', { name: 'Connection' })).toHaveValue(
      'Planets in order from the Sun',
    );
  });

  it('is offered for neither a wall nor a Missing Vowels question', () => {
    trpc.questions.get.useQuery.mockReturnValue(missingVowels({}));
    renderEditor();

    expect(
      screen.queryByRole('button', { name: /^Change to/ }),
    ).not.toBeInTheDocument();
  });
});
