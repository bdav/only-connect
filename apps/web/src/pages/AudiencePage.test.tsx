import { StrictMode, useState } from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PublicView } from 'game';
import AudiencePage from './AudiencePage';

const trpc = vi.hoisted(() => ({
  sessions: { watch: { useSubscription: vi.fn() } },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const text = (value: string) => ({ kind: 'text' as const, text: value });

/** What the audience gets while a Connections question is played. */
type ConnectionsView = Extract<PublicView, { roundType: 'CONNECTIONS' }>;

const view = (shown: Partial<ConnectionsView> = {}): ConnectionsView => ({
  finished: false,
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
  timer: null,
  ...shown,
});

function watching(shown: Partial<ConnectionsView>) {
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
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/watch/:identifier" element={<AudiencePage />} />
        </Routes>
        <Location />
      </MemoryRouter>
    </StrictMode>,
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

  describe('once the session is finished', () => {
    const finished = (scoreboard: PublicView['scoreboard']) =>
      trpc.sessions.watch.useSubscription.mockReturnValue({
        status: 'pending',
        data: { finished: true, scoreboard },
        error: null,
      });

    it('shows the final scoreboard, and nothing of the last question', () => {
      finished([
        { name: 'Owls', score: 12 },
        { name: 'Larks', score: 9 },
      ]);
      renderAudience();

      expect(
        screen.getByRole('heading', { name: 'Final scores' }),
      ).toBeInTheDocument();
      const scores = within(
        screen.getByRole('region', { name: 'Scores' }),
      ).getAllByRole('listitem');
      expect(scores.map((team) => team.textContent)).toEqual([
        expect.stringMatching(/Owls.*12/),
        expect.stringMatching(/Larks.*9/),
      ]);
      expect(screen.queryByText(/Question/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('list', { name: 'Clues' }),
      ).not.toBeInTheDocument();
    });

    it('says the quiz is over in a session from before teams', () => {
      finished([]);
      renderAudience();

      expect(screen.getByText(/The quiz is over/)).toBeInTheDocument();
    });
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

  describe('the timer', () => {
    const serverTime = Date.parse('2026-12-16T20:00:00Z');
    const timer = { durationMs: 40_000, remainingMs: 40_000, startedAt: null };
    const shownTime = () => screen.getByRole('timer').textContent;

    afterEach(() => {
      vi.useRealTimers();
    });

    type Update = PublicView & { serverTime: number };
    let receive: (update: Update) => void;

    /** The screen, its clock `fast` ms ahead, as its first view arrives. */
    function receiving(shown: Partial<ConnectionsView>, fast = 0) {
      vi.useFakeTimers({ now: serverTime + fast });
      trpc.sessions.watch.useSubscription.mockImplementation(
        function useUpdates(_, options: { onData: (update: Update) => void }) {
          const [data, setData] = useState<Update>();
          receive = (update) =>
            act(() => {
              options.onData(update);
              setData(update);
            });
          return { status: 'pending', data, error: null };
        },
      );
      renderAudience();
      receive({ ...view(shown), serverTime });
    }

    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    it('is not there until the host starts it', () => {
      receiving({ timer: null });

      expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('counts down from when the server started it', () => {
      receiving({ timer: { ...timer, startedAt: serverTime - 15_000 } });

      expect(shownTime()).toBe('0:25');
      pass(1_000);
      expect(shownTime()).toBe('0:24');
      pass(14_500);
      expect(shownTime()).toBe('0:10');
    });

    it("counts down the same when this screen's clock is wrong", () => {
      for (const fast of [-7 * 60_000, 7 * 60_000]) {
        receiving(
          { timer: { ...timer, startedAt: serverTime - 15_000 } },
          fast,
        );

        expect(shownTime()).toBe('0:25');
        pass(5_000);
        expect(shownTime()).toBe('0:20');
        cleanup();
      }
    });

    it('keeps in step when an update arrives late', () => {
      receiving({ timer });
      pass(5_000);

      // Started 3 s in, but the news took 2 s to get here
      const startedAt = serverTime + 3_000;
      receive({
        ...view({ timer: { ...timer, startedAt } }),
        serverTime: startedAt,
      });

      expect(shownTime()).toBe('0:38');
    });

    it('stands still while paused, showing minutes and seconds', () => {
      receiving({ timer: { ...timer, remainingMs: 95_400 } });

      expect(shownTime()).toBe('1:36');
      pass(10_000);
      expect(shownTime()).toBe('1:36');
    });

    it("waits on nothing, then says time's up once the server has", () => {
      receiving({ timer: { ...timer, startedAt: serverTime - 41_000 } });
      expect(shownTime()).toBe('0:00');
      cleanup();

      receiving({ timer: { ...timer, remainingMs: 0 } });
      expect(shownTime()).toBe("Time's up");
    });
  });
});
