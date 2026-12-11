import { cleanup, render, screen, within } from '@testing-library/react';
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
    newAudienceIdentifier: { useMutation: vi.fn() },
    updates: { useSubscription: vi.fn() },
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
const newAudienceIdentifier = vi.fn();
const setData = vi.fn();

function showing(state: Partial<SessionState>) {
  trpc.sessions.get.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      id: 'session-1',
      audienceIdentifier: 'frosty-toucan',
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
  trpc.sessions.newAudienceIdentifier.useMutation.mockReturnValue({
    mutateAsync: newAudienceIdentifier,
    isPending: false,
  });
  showing({});
});

async function renderPresenter({ uncover = true } = {}) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/sessions/:sessionId" element={<PresenterPage />} />
      </Routes>
    </MemoryRouter>,
  );
  if (uncover) {
    await user.click(
      screen.getByRole('button', { name: 'Show clues and answers' }),
    );
  }
  return user;
}

const clues = () =>
  within(screen.getByRole('list', { name: 'Clues' })).getAllByRole('listitem');

const main = (name: string | RegExp) => screen.getByRole('button', { name });

describe('PresenterPage', () => {
  it('covers the clues and answers until the host says only they can see them', async () => {
    const user = await renderPresenter({ uncover: false });

    expect(
      screen.getByRole('heading', { name: 'Quizmaster view' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/only you should see this screen/i)).toBeVisible();
    expect(screen.queryByText('Mercury')).not.toBeInTheDocument();
    expect(screen.queryByText('Rocky planets')).not.toBeInTheDocument();
    expect(
      screen.queryByText('The four inner planets'),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Show clues and answers' }),
    );
    expect(screen.getByText('Mercury')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Hide screen' }));
    expect(screen.queryByText('Mercury')).not.toBeInTheDocument();
  });

  it('shows every clue and the connection, marking what the room has seen', async () => {
    showing({ cluesRevealed: 2 });
    await renderPresenter();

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

  it("shows the explanation as the host's own note, never to be revealed", async () => {
    await renderPresenter();

    const explanation = screen.getByRole('region', { name: 'Explanation' });
    expect(explanation).toHaveTextContent('The four inner planets');
    expect(explanation).toHaveTextContent('Only you see this');
    expect(explanation).not.toHaveTextContent(/Revealed|Hidden/);
    expect(
      screen.queryByRole('button', { name: /explanation/i }),
    ).not.toBeInTheDocument();
  });

  it('says when a question has no explanation', async () => {
    showing({ question: 1 });
    await renderPresenter();

    expect(
      screen.getByRole('region', { name: 'Explanation' }),
    ).toHaveTextContent('No explanation');
  });

  it('offers one main step: each clue in turn, then the connection, then the next question', async () => {
    const steps: [Partial<SessionState>, string][] = [
      [{}, 'Reveal clue 1'],
      [{ cluesRevealed: 1 }, 'Reveal clue 2'],
      [{ cluesRevealed: 3 }, 'Reveal clue 4'],
      [{ cluesRevealed: 4 }, 'Reveal connection'],
      [{ cluesRevealed: 4, connectionRevealed: true }, 'Next question'],
    ];
    for (const [state, label] of steps) {
      showing(state);
      await renderPresenter();
      expect(main(label)).toBeEnabled();
      cleanup();
    }
  });

  it('ends the round with nothing more to do', async () => {
    showing({ question: 1, cluesRevealed: 4, connectionRevealed: true });
    await renderPresenter();

    expect(main('End of the round')).toBeDisabled();
  });

  it('sends the main step, and shows the state the server returns', async () => {
    const revealed = { ...initialState(), cluesRevealed: 1 };
    act.mockResolvedValue(revealed);
    const user = await renderPresenter();

    await user.click(main('Reveal clue 1'));

    expect(act).toHaveBeenCalledWith({
      id: 'session-1',
      action: { type: 'REVEAL_CLUE' },
    });
    const update = setData.mock.calls[0]![1];
    expect(update({ state: initialState() })).toEqual({ state: revealed });
  });

  it('shows the next clue, or hides the latest, from the clues themselves', async () => {
    act.mockResolvedValue(initialState());
    showing({ cluesRevealed: 2 });
    const user = await renderPresenter();

    // Clues go out in order, so only these two can be pressed
    expect(
      screen.queryByRole('button', { name: 'Clue 1: Mercury' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Clue 4: Mars' }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Clue 3: Earth', pressed: false }),
    );
    expect(act).toHaveBeenLastCalledWith({
      id: 'session-1',
      action: { type: 'REVEAL_CLUE' },
    });

    await user.click(
      screen.getByRole('button', { name: 'Clue 2: Venus', pressed: true }),
    );
    expect(act).toHaveBeenLastCalledWith({
      id: 'session-1',
      action: { type: 'HIDE_CLUE' },
    });
  });

  it('shows or hides the connection from the connection itself', async () => {
    act.mockResolvedValue(initialState());
    const user = await renderPresenter();

    await user.click(
      screen.getByRole('button', {
        name: 'Connection: Rocky planets',
        pressed: false,
      }),
    );
    expect(act).toHaveBeenLastCalledWith({
      id: 'session-1',
      action: { type: 'REVEAL_CONNECTION' },
    });
  });

  it('hides the connection again', async () => {
    act.mockResolvedValue(initialState());
    showing({ connectionRevealed: true });
    const user = await renderPresenter();

    await user.click(
      screen.getByRole('button', {
        name: 'Connection: Rocky planets',
        pressed: true,
      }),
    );
    expect(act).toHaveBeenLastCalledWith({
      id: 'session-1',
      action: { type: 'HIDE_CONNECTION' },
    });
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
    const user = await renderPresenter();

    await user.click(main('Reveal clue 1'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Every clue is already revealed.',
    );
    expect(trpc.useUtils().sessions.get.invalidate).toHaveBeenCalled();
  });

  it('shows the audience link in large type and as a QR code, even while covered', async () => {
    await renderPresenter({ uncover: false });

    const link = screen.getByRole('region', { name: 'Audience view' });
    expect(within(link).getByText('frosty-toucan')).toBeInTheDocument();
    expect(link).toHaveTextContent(
      `${window.location.host}/watch/frosty-toucan`,
    );
    expect(
      within(link).getByRole('img', { name: /QR code/ }),
    ).toBeInTheDocument();
  });

  it('copies the audience link, to open in another window', async () => {
    const user = await renderPresenter({ uncover: false });
    const link = screen.getByRole('region', { name: 'Audience view' });

    await user.click(within(link).getByRole('button', { name: /Copy link/ }));

    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/watch/frosty-toucan`,
    );
    expect(
      within(link).getByRole('button', { name: /Copied/ }),
    ).toBeInTheDocument();
  });

  it('makes a new audience link once the host confirms, cutting off the old one', async () => {
    newAudienceIdentifier.mockResolvedValue({
      audienceIdentifier: 'brave-narwhal',
    });
    const user = await renderPresenter({ uncover: false });
    const link = screen.getByRole('region', { name: 'Audience view' });

    await user.click(within(link).getByRole('button', { name: 'New link' }));
    expect(link).toHaveTextContent(/stop showing the quiz/);
    // The link about to go isn't shown while the host decides
    expect(link).not.toHaveTextContent('frosty-toucan');
    expect(within(link).queryByRole('img')).not.toBeInTheDocument();
    expect(newAudienceIdentifier).not.toHaveBeenCalled();
    await user.click(
      within(link).getByRole('button', { name: 'Make a new link' }),
    );

    expect(newAudienceIdentifier).toHaveBeenCalledWith({ id: 'session-1' });
    const update = setData.mock.calls.at(-1)![1];
    expect(update({ audienceIdentifier: 'frosty-toucan' })).toEqual({
      audienceIdentifier: 'brave-narwhal',
    });
  });

  it('can think better of making a new link', async () => {
    const user = await renderPresenter({ uncover: false });
    const link = screen.getByRole('region', { name: 'Audience view' });

    await user.click(within(link).getByRole('button', { name: 'New link' }));
    await user.click(within(link).getByRole('button', { name: 'Cancel' }));

    expect(newAudienceIdentifier).not.toHaveBeenCalled();
    expect(
      within(link).getByRole('button', { name: 'New link' }),
    ).toBeInTheDocument();
  });

  it('follows changes saved elsewhere, as from another tab', async () => {
    await renderPresenter();

    expect(trpc.sessions.updates.useSubscription).toHaveBeenCalledWith(
      { id: 'session-1' },
      expect.anything(),
    );
    const { onData } =
      trpc.sessions.updates.useSubscription.mock.calls.at(-1)![1];
    const before = {
      state: initialState(),
      audienceIdentifier: 'frosty-toucan',
    };
    const revealed = { ...initialState(), cluesRevealed: 1 };

    onData({ state: revealed });
    expect(setData.mock.calls.at(-1)![1](before)).toEqual({
      state: revealed,
      audienceIdentifier: 'frosty-toucan',
    });
    onData({ audienceIdentifier: 'brave-narwhal' });
    expect(setData.mock.calls.at(-1)![1](before)).toEqual({
      state: initialState(),
      audienceIdentifier: 'brave-narwhal',
    });
  });
});
