import { StrictMode, useState } from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS_VERSION, type PublicView } from 'game';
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

const version = SCREENS_VERSION;

/** What the subscription gives the screen: connected, unless said. */
const subscription = (result: object) =>
  trpc.sessions.watch.useSubscription.mockReturnValue({
    status: 'pending',
    data: undefined,
    error: null,
    reset: vi.fn(),
    ...result,
  });

const watching = (shown: Partial<ConnectionsView>) =>
  subscription({ data: { ...view(shown), version } });

/** Where the page has sent the browser, to check a typed link is tidied. */
function Location() {
  return <output aria-label="Location">{useLocation().pathname}</output>;
}

const Screen = ({ path }: { path: string }) => (
  <StrictMode>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/watch/:identifier" element={<AudiencePage />} />
      </Routes>
      <Location />
    </MemoryRouter>
  </StrictMode>
);

/** The screen, and how to render it again once something has changed. */
function renderAudience(path = '/watch/frosty-toucan') {
  const { rerender } = render(<Screen path={path} />);
  return () => rerender(<Screen path={path} />);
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

  describe('a Sequence', () => {
    type SequencesView = Extract<PublicView, { roundType: 'SEQUENCES' }>;

    const sequence = (shown: Partial<SequencesView> = {}) =>
      subscription({
        data: {
          finished: false,
          round: 0,
          roundType: 'SEQUENCES',
          question: 1,
          questionsInRound: 3,
          clues: [],
          fourthItem: null,
          rule: null,
          scoreboard: [{ name: 'Owls', score: 0 }],
          timer: null,
          ...shown,
          version,
        } satisfies SequencesView & { version: string },
      });

    const places = () =>
      within(screen.getByRole('list', { name: 'Sequence' })).getAllByRole(
        'listitem',
      );

    it('shows 4 places, the 4th a question mark until the answer is out', () => {
      sequence({ clues: [text('Mercury'), text('Venus')] });
      renderAudience();

      expect(screen.getByText(/Round 1: Sequences/)).toBeInTheDocument();
      expect(places().map((place) => place.textContent)).toEqual([
        'Mercury',
        'Venus',
        '',
        '?',
      ]);
      expect(screen.getByRole('region', { name: 'Rule' })).toHaveTextContent(
        '',
      );
    });

    it('shows the 4th item in its place, and the rule, once the answer is out', () => {
      sequence({
        clues: [text('Mercury')],
        fourthItem: text('Mars'),
        rule: 'Planets in order from the Sun',
      });
      renderAudience();

      expect(places().map((place) => place.textContent)).toEqual([
        'Mercury',
        '',
        '',
        'Mars',
      ]);
      expect(screen.getByRole('region', { name: 'Rule' })).toHaveTextContent(
        'Planets in order from the Sun',
      );
    });
  });

  describe('a Missing Vowels category', () => {
    type MissingVowelsView = Extract<
      PublicView,
      { roundType: 'MISSING_VOWELS' }
    >;

    const category = (shown: Partial<MissingVowelsView> = {}) =>
      subscription({
        data: {
          finished: false,
          round: 3,
          roundType: 'MISSING_VOWELS',
          question: 0,
          questionsInRound: 2,
          category: 'Planets',
          phraseCount: 4,
          current: null,
          scoreboard: [{ name: 'Owls', score: 0 }],
          timer: null,
          ...shown,
          version,
        } satisfies MissingVowelsView & { version: string },
      });

    const puzzle = () => screen.getByRole('region', { name: 'Puzzle' });

    it('shows the category as it opens, with no puzzle yet', () => {
      category();
      renderAudience();

      expect(screen.getByText(/Round 4: Missing Vowels/)).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Planets' }),
      ).toBeInTheDocument();
      expect(puzzle()).toHaveTextContent('');
    });

    it('shows the current puzzle and which of how many it is, without its phrase', () => {
      category({ current: { number: 2, puzzle: 'VN S', phrase: null } });
      renderAudience();

      expect(screen.getByText('2 of 4')).toBeInTheDocument();
      expect(puzzle()).toHaveTextContent('VN S');
      expect(
        screen.queryByRole('region', { name: 'Phrase' }),
      ).toHaveTextContent('');
    });

    it('shows the phrase beneath its puzzle once it is out', () => {
      category({ current: { number: 2, puzzle: 'VN S', phrase: 'Venus' } });
      renderAudience();

      expect(screen.getByRole('region', { name: 'Phrase' })).toHaveTextContent(
        'Venus',
      );
    });
  });

  describe('a Connecting Wall', () => {
    type WallView = Extract<PublicView, { roundType: 'WALL' }>;

    const texts = [
      'Trent',
      'John',
      'Lump',
      'Brie',
      'Severn',
      'Stephen',
      'Cheap',
      'Edam',
      'Thames',
      'Harold',
      'Melon',
      'Feta',
      'Tyne',
      'Alfred',
      'Mile',
      'Gouda',
    ];
    const tiles = (places: number[], selected: number[] = []) =>
      places.map((tile) => ({
        tile,
        text: texts[tile]!,
        selected: selected.includes(tile),
      }));

    const wall = (shown: Partial<WallView> = {}) =>
      subscription({
        data: {
          finished: false,
          round: 2,
          roundType: 'WALL',
          question: 0,
          questionsInRound: 1,
          team: 'Larks',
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
          ...shown,
          version,
        } satisfies WallView & { version: string },
      });

    const shownTiles = () =>
      within(screen.getByRole('list', { name: 'Tiles' })).queryAllByRole(
        'listitem',
      );

    it('shows that a wall is next, and who plays it, with its 16 places empty', () => {
      wall();
      renderAudience();

      expect(screen.getByText(/Round 3: Connecting Wall/)).toBeInTheDocument();
      expect(screen.getByText('Larks play the wall')).toBeInTheDocument();
      expect(shownTiles()).toHaveLength(16);
      expect(screen.getByRole('list', { name: 'Tiles' })).toHaveTextContent('');
    });

    it('shows the tiles in their places, marking those selected, by their places alone', () => {
      wall({ shown: true, tiles: tiles([...texts.keys()], [5, 2]) });
      renderAudience();

      expect(shownTiles().map((tile) => tile.textContent)).toEqual(
        texts.map((text, place) =>
          [2, 5].includes(place) ? `${text}, selected` : text,
        ),
      );
      expect(
        shownTiles().map((tile) => tile.getAttribute('data-tile')),
      ).toEqual(texts.map((_, place) => String(place)));
    });

    it('lays out the groups found in rows, labelled by the order found, then the tiles left', () => {
      wall({
        shown: true,
        groups: [
          {
            found: true,
            clues: [2, 6, 10, 14].map((tile) => ({ tile, text: texts[tile]! })),
            connection: null,
          },
        ],
        tiles: tiles([0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15]),
        failedAttempts: 1,
      });
      renderAudience();

      expect(screen.getByRole('group', { name: 'Group 1' })).toHaveTextContent(
        'LumpCheapMelonMile',
      );
      expect(shownTiles()).toHaveLength(12);
      expect(screen.getByText('1 failed attempt')).toBeInTheDocument();
    });

    it("shows the lives left, and says when time's up", () => {
      wall({ shown: true, tiles: tiles([0, 1]), lives: 2 });
      renderAudience();
      expect(screen.getByText('2 lives left')).toBeInTheDocument();
      cleanup();

      wall({ shown: true, tiles: tiles([0, 1]), frozen: 'TIME_UP' });
      renderAudience();
      expect(screen.getByText("Time's up")).toBeInTheDocument();
    });

    it("shows each group's connection beneath it once out", () => {
      wall({
        shown: true,
        groups: [
          {
            found: true,
            clues: [3, 7, 11, 15].map((tile) => ({ tile, text: texts[tile]! })),
            connection: 'Cheeses',
          },
          {
            found: false,
            clues: [1, 5, 9, 13].map((tile) => ({ tile, text: texts[tile]! })),
            connection: null,
          },
        ],
      });
      renderAudience();

      expect(screen.getByRole('group', { name: 'Group 1' })).toHaveTextContent(
        'Cheeses',
      );
      expect(
        screen.getByRole('group', { name: 'Group 2, not found' }),
      ).toBeInTheDocument();
    });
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
      subscription({ data: { finished: true, scoreboard, version } });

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
    subscription({
      status: 'error',
      data: { ...view({ clues: [text('Mercury')] }), version },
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
    subscription({ status: 'connecting' });
    renderAudience();

    expect(screen.getByText(/Connecting/)).toBeInTheDocument();
  });

  describe('a dropped connection', () => {
    const indicator = () => screen.queryByText('Reconnecting…');

    it('keeps showing the question, with a quiet word, until it is back', () => {
      watching({ clues: [text('Mercury')] });
      const again = renderAudience();
      expect(indicator()).not.toBeInTheDocument();

      // As when it has to subscribe again, which forgets what it had
      subscription({ status: 'connecting' });
      again();
      expect(screen.getByText('Mercury')).toBeInTheDocument();
      expect(indicator()).toBeInTheDocument();

      watching({ clues: [text('Mercury'), text('Venus')] });
      again();
      expect(screen.getByText('Venus')).toBeInTheDocument();
      expect(indicator()).not.toBeInTheDocument();
    });

    it('is never taken for a link to no quiz', () => {
      watching({ clues: [text('Mercury')] });
      const again = renderAudience();

      subscription({
        status: 'error',
        error: new TRPCClientError('Unknown error'),
      });
      again();

      expect(screen.queryByText(/No quiz is showing/)).not.toBeInTheDocument();
      expect(screen.getByText('Mercury')).toBeInTheDocument();
      expect(indicator()).toBeInTheDocument();
    });
  });

  describe("a view of a shape this build doesn't know", () => {
    const reload = vi.fn();
    const another = { data: { ...view(), version: 'another' } };
    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    beforeEach(() => {
      vi.useFakeTimers();
      reload.mockClear();
      vi.stubGlobal('location', { reload });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it('reloads the page, showing the last it could read till then', () => {
      watching({ clues: [text('Mercury')] });
      const again = renderAudience();
      pass(60_000);
      expect(reload).not.toHaveBeenCalled();

      subscription(another);
      again();

      expect(reload).toHaveBeenCalledOnce();
      expect(screen.getByText('Mercury')).toBeInTheDocument();
    });

    it('reloads no more than once a minute, as the new page may not be out yet', () => {
      subscription(another);
      renderAudience();

      expect(screen.getByText(/Connecting/)).toBeInTheDocument();
      pass(59_999);
      expect(reload).not.toHaveBeenCalled();
      pass(1);
      expect(reload).toHaveBeenCalledOnce();
    });

    it("doesn't reload while the connection is dropped, which would leave nothing to see", () => {
      watching({ clues: [text('Mercury')] });
      const again = renderAudience();
      subscription(another);
      again();

      subscription({ status: 'connecting' });
      again();
      pass(60_000);
      expect(reload).not.toHaveBeenCalled();

      subscription({ data: { ...another.data } });
      again();
      expect(reload).toHaveBeenCalledOnce();
    });

    it("doesn't reload if one it knows arrives first", () => {
      subscription(another);
      const again = renderAudience();
      pass(30_000);

      watching({ clues: [text('Mercury')] });
      again();
      pass(60_000);

      expect(reload).not.toHaveBeenCalled();
      expect(screen.getByText('Mercury')).toBeInTheDocument();
    });
  });

  describe('the timer', () => {
    const serverTime = Date.parse('2026-12-16T20:00:00Z');
    const timer = { durationMs: 40_000, remainingMs: 40_000, startedAt: null };
    const shownTime = () => screen.getByRole('timer').textContent;

    afterEach(() => {
      vi.useRealTimers();
    });

    type Update = PublicView & { serverTime: number; version: string };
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
          return { status: 'pending', data, error: null, reset: vi.fn() };
        },
      );
      renderAudience();
      receive({ ...view(shown), serverTime, version });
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
        version,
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
