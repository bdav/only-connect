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
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const saveQuestion = vi.fn();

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
      get: { setData: vi.fn() },
      list: { invalidate: vi.fn() },
    },
    games: { list: { invalidate: vi.fn() } },
  });
  trpc.questions.get.useQuery.mockReturnValue(missingVowels({}));
  trpc.questions.save.useMutation.mockReturnValue({
    mutateAsync: saveQuestion,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderEditor() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/questions/q-1']}>
        <Routes>
          <Route
            path="/questions/:questionId"
            element={<QuestionEditorPage />}
          />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );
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
  group(groupNumber).getByRole('textbox', { name: `Clue ${number}` });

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
      expect.stringContaining('the same as clue 4 in group 1'),
    );
    expect(wallClue(1, 4)).toHaveAccessibleDescription(
      expect.stringContaining('the same as clue 4 in group 4'),
    );
    expect(wallClue(1, 1)).not.toHaveAttribute('aria-invalid');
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
  const solved = (connection: string) =>
    preview().getByRole('group', { name: connection }).querySelectorAll('li');

  // The highest draws leave the wall in the order it was written
  beforeEach(() => randomDraws(0.999));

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

  it('locks a right group together, labelled with its connection', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Alfred', 'John', 'Harold', 'Stephen');

    expect([...solved('Kings')].map((clue) => clue.textContent)).toEqual([
      'John',
      'Stephen',
      'Harold',
      'Alfred',
    ]);
    expect(tiles()).toHaveLength(12);
    expect(tiles()).not.toContain('John');
    expect(preview().getByRole('status')).toHaveTextContent('Kings');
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

    expect(solved('Rivers')).toHaveLength(4);
  });

  it('fills in the last group once three are found, then can be played again', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Trent', 'Severn', 'Thames', 'Tyne');
    expect(tile('John')).toHaveFocus();
    await pick(user, 'Brie', 'Edam', 'Feta', 'Gouda');
    await pick(user, 'John', 'Stephen', 'Harold', 'Alfred');

    expect(solved('Anagrams')).toHaveLength(4);
    expect(
      preview().queryByRole('group', { name: 'Clues to group' }),
    ).not.toBeInTheDocument();

    const reshuffle = preview().getByRole('button', { name: 'Reshuffle' });
    expect(reshuffle).toHaveFocus();
    await user.click(reshuffle);

    expect(tiles()).toHaveLength(16);
  });

  it('shows the solution when asked', async () => {
    const user = openWall(completeWall);

    await pick(user, 'Brie', 'Edam');
    await user.click(preview().getByRole('button', { name: 'Show solution' }));

    for (const connection of ['Rivers', 'Kings', 'Anagrams', 'Cheeses']) {
      expect(solved(connection)).toHaveLength(4);
    }
  });

  it('saves nothing as it is played', async () => {
    const user = openWall(completeWall);
    await autosave();
    saveQuestion.mockClear();

    await pick(user, 'Trent', 'Severn', 'Thames', 'Tyne');
    await user.click(preview().getByRole('button', { name: 'Show solution' }));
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
    expect(saveQuestion).toHaveBeenLastCalledWith({
      id: 'q-1',
      difficulty: null,
      content: expect.objectContaining({ connection: 'Rocky planets' }),
    });
  });
});
