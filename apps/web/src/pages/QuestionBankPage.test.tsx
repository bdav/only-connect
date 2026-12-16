import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QuestionBankPage from './QuestionBankPage';

const trpc = vi.hoisted(() => ({
  questions: {
    list: { useQuery: vi.fn() },
    create: { useMutation: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const createQuestion = vi.fn();

const question = (
  codename: string,
  roundType: 'CONNECTIONS' | 'MISSING_VOWELS',
  title: string | null,
) => ({
  id: `q-${codename}`,
  codename,
  title,
  roundType,
  difficulty: null,
  playable: false,
});

beforeEach(() => {
  vi.clearAllMocks();
  trpc.questions.list.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: [
      question('Quiet Heron', 'MISSING_VOWELS', null),
      question('Brave Otter', 'MISSING_VOWELS', 'Board games'),
      question('Calm Yak', 'CONNECTIONS', null),
    ],
  });
  trpc.questions.create.useMutation.mockReturnValue({
    mutate: createQuestion,
    isPending: false,
    isError: false,
  });
});

function renderBank() {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <QuestionBankPage />
    </MemoryRouter>,
  );
  return user;
}

const row = (codename: string) =>
  screen.getByRole('row', { name: new RegExp(codename) });

describe('My Question Bank', () => {
  it('says a Missing Vowels question has no category yet, and hides one that has', () => {
    renderBank();

    expect(row('Quiet Heron')).toHaveTextContent('No category yet');
    expect(row('Brave Otter')).toHaveTextContent('Missing Vowels');
    expect(row('Brave Otter')).not.toHaveTextContent('Board games');
    expect(row('Calm Yak')).toHaveTextContent('No connection yet');
  });

  it('shows a category when asked', async () => {
    const user = renderBank();

    await user.click(
      within(row('Brave Otter')).getByRole('button', {
        name: 'Show the title of Brave Otter',
      }),
    );

    expect(row('Brave Otter')).toHaveTextContent('Board games');
  });

  it.each([
    ['Connections', 'CONNECTIONS'],
    ['Missing Vowels', 'MISSING_VOWELS'],
  ])('creates a new %s question', async (label, roundType) => {
    const user = renderBank();

    await user.click(
      screen.getByRole('button', { name: `New ${label} question` }),
    );

    expect(createQuestion).toHaveBeenCalledWith({ roundType });
  });
});
