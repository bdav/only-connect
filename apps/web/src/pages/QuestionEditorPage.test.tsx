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

/** Spacing drawn from these numbers in turn, then the last one again. */
function spacingDraws(...numbers: number[]) {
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
    spacingDraws(0.999);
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
    spacingDraws(0);
    const user = renderEditor();

    await user.type(phrase(1), 'Mnply');
    spacingDraws(0.999);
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
    spacingDraws(0);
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
    spacingDraws(0.999);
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
