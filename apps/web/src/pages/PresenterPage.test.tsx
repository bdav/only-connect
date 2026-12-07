import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CUSTOM_DEFAULT_SETTINGS, initialState, type SessionState } from 'game';
import PresenterPage from './PresenterPage';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  sessions: {
    get: { useQuery: vi.fn() },
    act: { useMutation: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const text = (value: string) => ({ kind: 'text' as const, text: value });

const question = (id: string, explanation = '') => ({
  id,
  codename: `Codename ${id}`,
  roundType: 'CONNECTIONS' as const,
  content: {
    clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
    connection: 'Rocky planets',
    explanation,
  },
});

const snapshot = {
  rounds: [
    {
      type: 'CONNECTIONS' as const,
      questions: [question('q1', 'The four inner planets'), question('q2')],
    },
  ],
};

const act = vi.fn();
const setData = vi.fn();

function showing(state: Partial<SessionState>) {
  trpc.sessions.get.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      id: 'session-1',
      gameId: 'game-1',
      gameName: 'Friday night',
      settings: CUSTOM_DEFAULT_SETTINGS,
      snapshot,
      state: { ...initialState(), ...state },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  trpc.useUtils.mockReturnValue({
    sessions: { get: { setData, invalidate: vi.fn() } },
  });
  trpc.sessions.act.useMutation.mockReturnValue({
    mutateAsync: act,
    isPending: false,
  });
  showing({});
});

function renderPresenter() {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/sessions/:sessionId" element={<PresenterPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return user;
}

const clues = () =>
  within(screen.getByRole('list', { name: 'Clues' })).getAllByRole('listitem');

describe('PresenterPage', () => {
  it('shows every clue and the connection, marking what the room has seen', () => {
    showing({ cluesRevealed: 2 });
    renderPresenter();

    expect(clues().map((clue) => clue.textContent)).toEqual([
      expect.stringMatching(/Mercury.*Revealed/),
      expect.stringMatching(/Venus.*Revealed/),
      expect.stringMatching(/Earth.*Hidden/),
      expect.stringMatching(/Mars.*Hidden/),
    ]);
    expect(
      screen.getByRole('region', { name: 'Connection' }),
    ).toHaveTextContent(/Rocky planets.*Hidden/);
  });

  it("shows the explanation as the host's own note, never to be revealed", () => {
    renderPresenter();

    const explanation = screen.getByRole('region', { name: 'Explanation' });
    expect(explanation).toHaveTextContent('The four inner planets');
    expect(explanation).toHaveTextContent('Only you see this');
    expect(explanation).not.toHaveTextContent(/Revealed|Hidden/);
    expect(
      screen.queryByRole('button', { name: /explanation/i }),
    ).not.toBeInTheDocument();
  });

  it('says when a question has no explanation', () => {
    showing({ question: 1 });
    renderPresenter();

    expect(
      screen.getByRole('region', { name: 'Explanation' }),
    ).toHaveTextContent('No explanation');
  });

  it('sends a reveal, and shows the state the server returns', async () => {
    const revealed = { ...initialState(), cluesRevealed: 1 };
    act.mockResolvedValue(revealed);
    const user = renderPresenter();

    await user.click(screen.getByRole('button', { name: 'Reveal next clue' }));

    expect(act).toHaveBeenCalledWith({
      id: 'session-1',
      action: { type: 'REVEAL_CLUE' },
    });
    const update = setData.mock.calls[0]![1];
    expect(update({ state: initialState() })).toEqual({ state: revealed });
  });

  it('offers only what can be done now', () => {
    showing({ cluesRevealed: 4, question: 1 });
    renderPresenter();

    expect(
      screen.getByRole('button', { name: 'Reveal next clue' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Reveal connection' }),
    ).toBeEnabled();
    // The last question in the round
    expect(
      screen.getByRole('button', { name: 'Next question' }),
    ).toBeDisabled();
  });

  it('says so when the server refuses, and reloads the session', async () => {
    act.mockRejectedValue(
      TRPCClientError.from({
        error: {
          message: 'Every clue is already revealed.',
          code: -32600,
          data: { code: 'BAD_REQUEST', httpStatus: 400 },
        },
      }),
    );
    const user = renderPresenter();

    await user.click(screen.getByRole('button', { name: 'Reveal next clue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Every clue is already revealed.',
    );
    expect(trpc.useUtils().sessions.get.invalidate).toHaveBeenCalled();
  });
});
