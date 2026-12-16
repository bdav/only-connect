import { render, screen, within } from '@testing-library/react';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type PublicView } from 'game';
import AudiencePage from './AudiencePage';

const trpc = vi.hoisted(() => ({
  sessions: { watch: { useSubscription: vi.fn() } },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const text = (value: string) => ({ kind: 'text' as const, text: value });

const view = (shown: Partial<PublicView> = {}): PublicView => ({
  round: 0,
  roundType: 'CONNECTIONS',
  question: 1,
  questionsInRound: 3,
  clueCount: 4,
  clues: [],
  connection: null,
  scoreboard: [
    { name: 'Owls', score: 0 },
    { name: 'Larks', score: 0 },
  ],
  ...shown,
});

function watching(shown: Partial<PublicView>) {
  trpc.sessions.watch.useSubscription.mockReturnValue({
    status: 'pending',
    data: view(shown),
    error: null,
  });
}

/** Where the page has sent the browser, to check a typed link is tidied. */
function Location() {
  return <output aria-label="Location">{useLocation().pathname}</output>;
}

function renderAudience(path = '/watch/frosty-toucan') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/watch/:identifier" element={<AudiencePage />} />
      </Routes>
      <Location />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  watching({});
});

describe('the audience screen', () => {
  it('shows where play is, and a place for each clue not yet revealed', () => {
    renderAudience();

    expect(screen.getByText(/Round 1: Connections/)).toBeInTheDocument();
    expect(screen.getByText(/Question 2 of 3/)).toBeInTheDocument();
    const clues = screen.getByRole('list', { name: 'Clues' });
    expect(within(clues).getAllByRole('listitem')).toHaveLength(4);
    expect(clues).toHaveTextContent('');
  });

  it('shows the revealed clues, and not the connection before it is out', () => {
    watching({ clues: [text('Mercury'), text('Venus')] });
    renderAudience();

    const clues = screen.getByRole('list', { name: 'Clues' });
    expect(within(clues).getByText('Mercury')).toBeInTheDocument();
    expect(within(clues).getByText('Venus')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Connection' }),
    ).not.toHaveTextContent('Rocky planets');
  });

  it('shows the connection once it is out', () => {
    watching({ connection: 'Rocky planets' });
    renderAudience();

    expect(
      screen.getByRole('region', { name: 'Connection' }),
    ).toHaveTextContent('Rocky planets');
  });

  it("shows each team's score, in order", () => {
    watching({
      scoreboard: [
        { name: 'Owls', score: 5 },
        { name: 'Larks', score: 3 },
      ],
    });
    renderAudience();

    const scores = within(
      screen.getByRole('region', { name: 'Scores' }),
    ).getAllByRole('listitem');
    expect(scores.map((team) => team.textContent)).toEqual([
      expect.stringMatching(/Owls.*5/),
      expect.stringMatching(/Larks.*3/),
    ]);
  });

  it('shows one cooperative team the same way', () => {
    watching({ scoreboard: [{ name: 'Everyone', score: 8 }] });
    renderAudience();

    expect(
      within(screen.getByRole('region', { name: 'Scores' })).getByRole(
        'listitem',
      ),
    ).toHaveTextContent(/Everyone.*8/);
  });

  it('has no controls', () => {
    watching({ clues: [text('Mercury')], connection: 'Rocky planets' });
    renderAudience();

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('watches the identifier as typed, and tidies the link to match', () => {
    renderAudience('/watch/Frosty Toucan');

    expect(trpc.sessions.watch.useSubscription).toHaveBeenCalledWith(
      { identifier: 'frosty-toucan' },
      expect.anything(),
    );
    expect(screen.getByLabelText('Location')).toHaveTextContent(
      '/watch/frosty-toucan',
    );
  });

  it('says when no session is showing at the link, as after a new one is made', () => {
    trpc.sessions.watch.useSubscription.mockReturnValue({
      status: 'error',
      data: view({ clues: [text('Mercury')] }),
      error: new TRPCClientError('No session is showing at this link.', {
        result: {
          error: {
            message: 'No session is showing at this link.',
            code: -32004,
            data: { code: 'NOT_FOUND' },
          },
        },
      }),
    });
    renderAudience();

    expect(
      screen.getByText(/No quiz is showing at frosty-toucan/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Mercury')).not.toBeInTheDocument();
  });

  it('says it is connecting before the first view arrives', () => {
    trpc.sessions.watch.useSubscription.mockReturnValue({
      status: 'connecting',
      data: undefined,
      error: null,
    });
    renderAudience();

    expect(screen.getByText(/Connecting/)).toBeInTheDocument();
  });
});
