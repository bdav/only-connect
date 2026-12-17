import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GameBuilderPage from './GameBuilderPage';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  games: {
    get: { useQuery: vi.fn() },
    save: { useMutation: vi.fn() },
  },
  questions: {
    list: { useQuery: vi.fn() },
    create: { useMutation: vi.fn() },
  },
  sessions: {
    start: { useMutation: vi.fn() },
    list: { useQuery: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const question = (id: string, codename: string, playable = true) => ({
  id,
  codename,
  title: null,
  roundType: 'CONNECTIONS' as const,
  difficulty: null,
  playable,
});
const otter = question('q-otter', 'Brave Otter');
const yak = question('q-yak', 'Calm Yak', false);
const toucan = question('q-toucan', 'Frosty Toucan');

/** The game's sessions, newest first, as the server lists them. */
const played = (sessions: object[]) =>
  trpc.sessions.list.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: sessions,
  });

/** The dialog the teams are set up in, if it's open. */
const dialog = () => screen.queryByRole('dialog', { name: 'Start a session' });

const saveGame = vi.fn();
const createQuestion = vi.fn();
const startSession = vi.fn();

beforeEach(() => {
  // Advancing by itself too, as userEvent waits on real time between steps
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  saveGame.mockResolvedValue(undefined);
  trpc.useUtils.mockReturnValue({
    games: { get: { setData: vi.fn() }, list: { invalidate: vi.fn() } },
    questions: { list: { setData: vi.fn(), invalidate: vi.fn() } },
  });
  trpc.games.get.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      id: 'game-1',
      name: 'Friday night',
      rounds: [{ type: 'CONNECTIONS', questions: [otter, yak] }],
    },
  });
  trpc.questions.list.useQuery.mockReturnValue({
    isPending: false,
    isError: false,
    data: [toucan, otter, yak],
  });
  played([]);
  trpc.games.save.useMutation.mockReturnValue({ mutateAsync: saveGame });
  trpc.sessions.start.useMutation.mockReturnValue({
    mutateAsync: startSession,
    isPending: false,
  });
  trpc.questions.create.useMutation.mockReturnValue({
    mutateAsync: createQuestion,
    isPending: false,
    isError: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Renders the page again, as news from the server does. */
let renderAgain: () => void;

function renderBuilder() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const page = () => (
    <StrictMode>
      <MemoryRouter initialEntries={['/games/game-1']}>
        <Routes>
          <Route path="/games/:gameId" element={<GameBuilderPage />} />
          <Route
            path="/questions/:questionId"
            element={<p>Editing a question</p>}
          />
          <Route
            path="/sessions/:sessionId"
            element={<p>Presenting a session</p>}
          />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );
  const { rerender } = render(page());
  renderAgain = () => rerender(page());
  return user;
}

type User = ReturnType<typeof userEvent.setup>;

/** Waits out autosave's delay, letting the save it starts settle. */
async function autosave() {
  await act(() => vi.advanceTimersByTimeAsync(800));
}

describe('GameBuilderPage', () => {
  it('names the incomplete questions and shows the game as a Draft', () => {
    renderBuilder();

    expect(screen.getAllByText('Draft')[0]).toBeInTheDocument();
    expect(
      screen.getByText(/Draft until this question is finished/),
    ).toHaveTextContent('Calm Yak');
  });

  it('keeps the game open, edits and all, when reading it again fails', async () => {
    const user = renderBuilder();
    const name = screen.getByDisplayValue('Friday night');
    await user.type(name, ' quiz');

    trpc.games.get.useQuery.mockReturnValue({
      isPending: false,
      isError: true,
      data: { id: 'game-1', name: 'Friday night', rounds: [] },
    });
    trpc.questions.list.useQuery.mockReturnValue({
      isPending: false,
      isError: true,
      data: [toucan, otter, yak],
    });
    renderAgain();

    expect(screen.getByDisplayValue('Friday night quiz')).toBeInTheDocument();
  });

  it('saves a new round with a question added from the bank', async () => {
    const user = renderBuilder();

    await user.click(
      screen.getByRole('button', { name: 'Add a Connections round' }),
    );
    const round2 = screen.getByRole('region', {
      name: 'Round 2: Connections',
    });
    await user.click(
      within(round2).getByRole('button', { name: 'Add from bank' }),
    );
    await user.click(
      within(round2).getByRole('button', { name: 'Add Frosty Toucan' }),
    );
    await autosave();

    expect(saveGame).toHaveBeenLastCalledWith({
      id: 'game-1',
      name: 'Friday night',
      rounds: [
        { type: 'CONNECTIONS', questionIds: ['q-otter', 'q-yak'] },
        { type: 'CONNECTIONS', questionIds: ['q-toucan'] },
      ],
    });
  });

  it('offers from the bank only questions not already in the round', async () => {
    const user = renderBuilder();
    const round1 = screen.getByRole('region', {
      name: 'Round 1: Connections',
    });

    await user.click(
      within(round1).getByRole('button', { name: 'Add from bank' }),
    );

    const picker = within(round1).getByRole('list', {
      name: 'Questions in your bank',
    });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Add Frosty Toucan']);
  });

  it('shows the bank apart from the round, under its own heading, until hidden again', async () => {
    const user = renderBuilder();
    const round1 = screen.getByRole('region', {
      name: 'Round 1: Connections',
    });

    await user.click(
      within(round1).getByRole('button', { name: 'Add from bank' }),
    );

    expect(
      within(round1).getByRole('region', {
        name: 'From your bank: Connections questions not in this round',
      }),
    ).toBeInTheDocument();
    const hide = within(round1).getByRole('button', { name: 'Hide bank' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');

    await user.click(hide);

    expect(
      within(round1).queryByRole('region', { name: /From your bank/ }),
    ).not.toBeInTheDocument();
    expect(
      within(round1).getByRole('button', { name: 'Add from bank' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    [
      'its close button',
      (user: User) =>
        user.click(screen.getByRole('button', { name: 'Close the bank' })),
    ],
    ['Escape', (user: User) => user.keyboard('{Escape}')],
  ])(
    'closes the bank with %s, back on the button that opened it',
    async (_, close) => {
      const user = renderBuilder();
      const round1 = screen.getByRole('region', {
        name: 'Round 1: Connections',
      });
      await user.click(
        within(round1).getByRole('button', { name: 'Add from bank' }),
      );
      within(round1).getByRole('button', { name: 'Add Frosty Toucan' }).focus();

      await close(user);

      expect(
        within(round1).queryByRole('region', { name: /From your bank/ }),
      ).not.toBeInTheDocument();
      expect(
        within(round1).getByRole('button', { name: 'Add from bank' }),
      ).toHaveFocus();
    },
  );

  it('stays open after each add, moving on to the next question and saying what was added', async () => {
    const user = renderBuilder();
    await user.click(
      screen.getByRole('button', { name: 'Add a Connections round' }),
    );
    const round2 = screen.getByRole('region', {
      name: 'Round 2: Connections',
    });
    await user.click(
      within(round2).getByRole('button', { name: 'Add from bank' }),
    );
    const bank = within(round2).getByRole('region', {
      name: /From your bank/,
    });

    await user.click(
      within(bank).getByRole('button', { name: 'Add Brave Otter' }),
    );
    expect(within(bank).getByRole('status')).toHaveTextContent(
      'Added Brave Otter to this round.',
    );
    expect(
      within(bank).getByRole('button', { name: 'Add Calm Yak' }),
    ).toHaveFocus();

    // The last in the list moves back to the one before it
    await user.keyboard('{Enter}');
    expect(within(bank).getByRole('status')).toHaveTextContent(
      'Added Calm Yak to this round.',
    );
    expect(
      within(bank).getByRole('button', { name: 'Add Frosty Toucan' }),
    ).toHaveFocus();

    // With none left, to the close button
    await user.keyboard('{Enter}');
    expect(
      within(bank).getByRole('button', { name: 'Close the bank' }),
    ).toHaveFocus();
    expect(bank).toHaveTextContent(
      'Every Connections question in your bank is in this round.',
    );
  });

  it('closes the bank with Escape while still on the button that opened it', async () => {
    const user = renderBuilder();
    const round1 = screen.getByRole('region', {
      name: 'Round 1: Connections',
    });
    await user.click(
      within(round1).getByRole('button', { name: 'Add from bank' }),
    );

    await user.keyboard('{Escape}');

    expect(
      within(round1).queryByRole('region', { name: /From your bank/ }),
    ).not.toBeInTheDocument();
    expect(
      within(round1).getByRole('button', { name: 'Add from bank' }),
    ).toHaveFocus();
  });

  it('removes a question from its round, and Ready follows', async () => {
    const user = renderBuilder();

    await user.click(
      screen.getByRole('button', { name: 'Remove Calm Yak from this round' }),
    );
    await autosave();

    expect(saveGame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rounds: [{ type: 'CONNECTIONS', questionIds: ['q-otter'] }],
      }),
    );
    expect(screen.queryByText(/Draft until/)).not.toBeInTheDocument();
  });

  it('creates a question in the round, saves the game with it, then opens it', async () => {
    createQuestion.mockResolvedValue({ id: 'q-new', codename: 'Shiny Newt' });
    const user = renderBuilder();

    await user.click(screen.getByRole('button', { name: 'New question' }));

    expect(createQuestion).toHaveBeenCalledWith({ roundType: 'CONNECTIONS' });
    expect(await screen.findByText('Editing a question')).toBeInTheDocument();
    expect(saveGame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rounds: [
          { type: 'CONNECTIONS', questionIds: ['q-otter', 'q-yak', 'q-new'] },
        ],
      }),
    );
  });

  it('stays in the game, saying so, when it cannot save the game with the new question', async () => {
    createQuestion.mockResolvedValue({ id: 'q-new', codename: 'Shiny Newt' });
    saveGame.mockRejectedValue(new Error('Network down'));
    const user = renderBuilder();

    await user.click(screen.getByRole('button', { name: 'New question' }));

    expect(
      await screen.findByText(
        /Shiny Newt is in your bank, but not yet saved in this game/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Editing a question')).not.toBeInTheDocument();
    // Autosave goes on trying with the question in the round
    await autosave();
    expect(saveGame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rounds: [
          { type: 'CONNECTIONS', questionIds: ['q-otter', 'q-yak', 'q-new'] },
        ],
      }),
    );
  });

  it('saves the latest edit, then starts a session and presents it', async () => {
    startSession.mockResolvedValue({ id: 'session-1' });
    const user = renderBuilder();
    await user.click(
      screen.getByRole('button', { name: 'Remove Calm Yak from this round' }),
    );

    await user.click(screen.getByRole('button', { name: 'Start session' }));
    const teams = screen.getByRole('form', { name: 'Teams' });
    await user.click(within(teams).getByRole('radio', { name: /two teams/ }));
    expect(startSession).not.toHaveBeenCalled();
    await user.click(
      within(teams).getByRole('button', { name: 'Start playing' }),
    );

    expect(saveGame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rounds: [{ type: 'CONNECTIONS', questionIds: ['q-otter'] }],
      }),
    );
    expect(startSession).toHaveBeenCalledWith({
      gameId: 'game-1',
      competition: 'COMPETITIVE',
      teamNames: ['Team 1', 'Team 2'],
    });
    expect(await screen.findByText('Presenting a session')).toBeInTheDocument();
  });

  it('starts one session however often Start is pressed while it saves', async () => {
    let saved = () => {};
    saveGame.mockReturnValue(
      new Promise<void>((resolve) => {
        saved = resolve;
      }),
    );
    startSession.mockResolvedValue({ id: 'session-1' });
    const user = renderBuilder();

    await user.click(screen.getByRole('button', { name: 'Start session' }));
    const teams = screen.getByRole('form', { name: 'Teams' });
    await user.click(
      within(teams).getByRole('button', { name: 'Start playing' }),
    );
    await user.click(within(teams).getByRole('button', { name: /Start/ }));
    // Nor can the dialog be closed under it
    expect(
      within(teams).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled();
    fireEvent(dialog()!, new Event('cancel', { cancelable: true }));
    expect(dialog()).toBeInTheDocument();
    await act(async () => saved());

    expect(await screen.findByText('Presenting a session')).toBeInTheDocument();
    expect(startSession).toHaveBeenCalledTimes(1);
  });

  describe('the team setup', () => {
    async function openSetup() {
      const user = renderBuilder();
      await user.click(screen.getByRole('button', { name: 'Start session' }));
      return user;
    }

    it('opens in a dialog over the page, which its Cancel closes', async () => {
      const user = await openSetup();
      expect(
        within(dialog()!).getByRole('form', { name: 'Teams' }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(dialog()).not.toBeInTheDocument();
      expect(startSession).not.toHaveBeenCalled();
    });

    /** The game holding these questions in one Connections round. */
    function holding(...questions: object[]) {
      trpc.games.get.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: {
          id: 'game-1',
          name: 'Friday night',
          rounds: [{ type: 'CONNECTIONS', questions }],
        },
      });
      trpc.questions.list.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: questions,
      });
    }

    it('names what the session will leave out, and why, above Start playing', async () => {
      const badger = {
        ...question('q-badger', 'Swift Badger'),
        roundType: 'SEQUENCES' as const,
      };
      holding(otter, badger, yak);
      await openSetup();

      const said =
        'Left out of this session: Swift Badger, now a Sequence; Calm Yak, not Ready yet.';
      const notice = within(dialog()!).getByRole('note', {
        name: 'Left out of this session',
      });
      expect(notice).toHaveTextContent(said);
      // Read out with the button that starts it, as well as in its place
      const startPlaying = within(dialog()!).getByRole('button', {
        name: 'Start playing',
      });
      expect(startPlaying).toHaveAccessibleDescription(said);
      expect(startPlaying).toBeEnabled();
    });

    it('names nothing when the session takes every question', async () => {
      holding(otter, toucan);
      await openSetup();

      expect(within(dialog()!).queryByText(/Left out/)).not.toBeInTheDocument();
    });

    it('is only ever opened by Start session, never closed', async () => {
      const user = await openSetup();

      await user.click(screen.getByRole('button', { name: 'Start session' }));

      expect(dialog()).toBeInTheDocument();
    });

    it('leaves the focus on Start session, for the dialog to give back', () => {
      renderBuilder();
      const start = screen.getByRole('button', { name: 'Start session' });

      // As in Safari, where clicking a button doesn't focus it
      fireEvent.click(start);

      expect(start).toHaveFocus();
    });

    it('closes on Escape', async () => {
      await openSetup();

      // What the browser sends for it
      fireEvent(dialog()!, new Event('cancel', { cancelable: true }));

      expect(dialog()).not.toBeInTheDocument();
    });

    it('closes on a press of the backdrop, but not one that began in the form', async () => {
      const user = await openSetup();
      const name = screen.getByRole('textbox', { name: 'Team name' });

      // A press on the backdrop lands on the dialog itself
      await user.pointer([
        { keys: '[MouseLeft>]', target: name },
        { keys: '[/MouseLeft]', target: dialog()! },
      ]);
      await user.click(name);
      expect(dialog()).toBeInTheDocument();
      await user.click(dialog()!);

      expect(dialog()).not.toBeInTheDocument();
    });

    it('stays open while a session starts, though the browser closes it', async () => {
      let fail = () => {};
      startSession.mockReturnValue(
        new Promise((_, reject) => {
          fail = () => reject(new Error('Failed to fetch'));
        }),
      );
      const user = await openSetup();
      await user.click(screen.getByRole('button', { name: 'Start playing' }));

      // As it does on a second Escape, without asking
      const shown = dialog() as HTMLDialogElement;
      shown.close();
      fireEvent(shown, new Event('close'));
      await act(async () => fail());

      expect(await within(dialog()!).findByRole('alert')).toHaveTextContent(
        "Couldn't start the session. Try again.",
      );
    });

    it('stays open if nothing is Ready any more, as after an edit in another tab', async () => {
      const user = await openSetup();
      const name = screen.getByRole('textbox', { name: 'Team name' });
      await user.clear(name);
      trpc.questions.list.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: [{ ...otter, playable: false }, yak],
      });

      await user.type(name, 'Wrens');
      renderAgain();

      expect(
        screen.getByRole('button', { name: 'Start session' }),
      ).toBeDisabled();
      expect(
        within(dialog()!).getByRole('textbox', { name: 'Team name' }),
      ).toHaveValue('Wrens');
    });

    it("says in the dialog when the session couldn't start, and can be tried again", async () => {
      startSession.mockRejectedValueOnce(new Error('Failed to fetch'));
      startSession.mockResolvedValue({ id: 'session-1' });
      const user = await openSetup();
      const startPlaying = () =>
        user.click(screen.getByRole('button', { name: 'Start playing' }));

      await startPlaying();
      expect(await within(dialog()!).findByRole('alert')).toHaveTextContent(
        "Couldn't start the session. Try again.",
      );
      await startPlaying();

      expect(
        await screen.findByText('Presenting a session'),
      ).toBeInTheDocument();
    });
  });

  it('says a session leaves out the questions not yet Ready', () => {
    renderBuilder();

    expect(
      screen.getByText(/Starting a session now leaves it out/),
    ).toBeInTheDocument();
  });

  it("can't start a session with nothing Ready to play", () => {
    trpc.games.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'game-1',
        name: 'Friday night',
        rounds: [{ type: 'CONNECTIONS', questions: [yak] }],
      },
    });
    renderBuilder();

    expect(
      screen.getByRole('button', { name: 'Start session' }),
    ).toBeDisabled();
  });
});

describe('a question converted since it was added', () => {
  const badger = {
    ...question('q-badger', 'Swift Badger'),
    roundType: 'SEQUENCES' as const,
  };

  beforeEach(() => {
    trpc.games.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'game-1',
        name: 'Friday night',
        rounds: [{ type: 'CONNECTIONS', questions: [otter, badger] }],
      },
    });
    trpc.questions.list.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: [otter, badger],
    });
  });

  /** A question's row in its round, by its grip. */
  const row = (codename: string) =>
    screen.getByRole('button', { name: `Move ${codename}` }).closest('li')!;

  it('is marked out of place in its round, saying what to do, and the game is a Draft', () => {
    renderBuilder();

    expect(row('Swift Badger')).toHaveTextContent('Now a Sequence');
    expect(within(row('Swift Badger')).queryByText('Ready')).toBeNull();
    expect(
      screen.getByText(/is now a Sequence/).closest('p'),
    ).toHaveTextContent(
      'Swift Badger is now a Sequence: remove it here and add it to a Sequences round. Starting a session now leaves it out.',
    );
    // The game's badge alone: its other question is Ready
    expect(screen.getAllByText('Draft')).toHaveLength(1);
    expect(screen.getAllByText('Ready')).toHaveLength(1);
  });

  it('stays in its round as the game saves, and the game is Ready once it is removed', async () => {
    const user = renderBuilder();

    await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
    await autosave();
    expect(saveGame).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rounds: [{ type: 'CONNECTIONS', questionIds: ['q-otter', 'q-badger'] }],
      }),
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Remove Swift Badger from this round',
      }),
    );

    expect(screen.queryByText(/is now a Sequence/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Ready')).toHaveLength(2);
  });
});

describe("the game's sessions", () => {
  const unfinished = {
    id: 'session-2',
    status: 'UNFINISHED',
    startedAt: '2026-12-12T20:00:00.000Z',
    finishedAt: null,
    teams: [
      { name: 'Wrens', score: 3 },
      { name: 'Finches', score: 0 },
    ],
  };
  const finished = {
    id: 'session-1',
    status: 'COMPLETED',
    startedAt: '2026-12-05T20:00:00.000Z',
    finishedAt: '2026-12-05T21:00:00.000Z',
    teams: [{ name: 'Everyone', score: 12 }],
  };
  const listed = () =>
    within(screen.getByRole('region', { name: 'Sessions' })).getAllByRole(
      'listitem',
    );

  it('are listed with their status, start date, teams and scores', () => {
    played([unfinished, finished, { ...finished, status: 'ENDED_EARLY' }]);
    renderBuilder();

    expect(trpc.sessions.list.useQuery.mock.lastCall![0]).toEqual({
      gameId: 'game-1',
    });
    const [latest, earlier, endedEarly] = listed();
    expect(latest).toHaveTextContent(
      new Date(unfinished.startedAt).toLocaleDateString(undefined, {
        dateStyle: 'medium',
      }),
    );
    expect(latest).toHaveTextContent(/Unfinished.*Wrens 3 · Finches 0/);
    expect(earlier).toHaveTextContent(/Completed.*Everyone 12/);
    expect(endedEarly).toHaveTextContent('Ended early');
  });

  it('offers to resume an unfinished one, and to open a finished one', async () => {
    played([unfinished, finished]);
    const user = renderBuilder();

    expect(
      within(listed()[1]!).getByRole('link', { name: /Final scores/ }),
    ).toHaveAttribute('href', '/sessions/session-1');
    await user.click(
      within(listed()[0]!).getByRole('link', { name: /Resume/ }),
    );

    expect(screen.getByText('Presenting a session')).toBeInTheDocument();
  });

  it("aren't mentioned before there are any, and say so if they can't be loaded", () => {
    renderBuilder();
    expect(
      screen.queryByRole('region', { name: 'Sessions' }),
    ).not.toBeInTheDocument();
    cleanup();

    trpc.sessions.list.useQuery.mockReturnValue({
      isPending: false,
      isError: true,
    });
    renderBuilder();
    expect(
      screen.getByText("Couldn't load this game's sessions."),
    ).toBeInTheDocument();
  });

  it("fill in the latest one's teams even if Start session is pressed before they load", async () => {
    trpc.sessions.list.useQuery.mockReturnValue({
      isPending: true,
      isError: false,
      data: undefined,
    });
    const user = renderBuilder();
    await user.click(screen.getByRole('button', { name: 'Start session' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();

    played([unfinished]);
    // Anything that renders the page again, as the sessions arriving does
    await user.click(screen.getByRole('button', { name: 'Show titles' }));

    expect(screen.getByRole('textbox', { name: 'Team 1' })).toHaveValue(
      'Wrens',
    );
  });

  it("start again with the latest one's teams filled in", async () => {
    played([unfinished, finished]);
    startSession.mockResolvedValue({ id: 'session-3' });
    const user = renderBuilder();

    await user.click(screen.getByRole('button', { name: 'Start session' }));
    await user.click(screen.getByRole('button', { name: 'Start playing' }));

    expect(startSession).toHaveBeenCalledWith({
      gameId: 'game-1',
      competition: 'COMPETITIVE',
      teamNames: ['Wrens', 'Finches'],
    });
  });
});

describe('a Missing Vowels round', () => {
  const heron = {
    ...question('q-heron', 'Quiet Heron'),
    roundType: 'MISSING_VOWELS' as const,
  };

  beforeEach(() => {
    trpc.questions.list.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: [heron, toucan, otter, yak],
    });
  });

  it('can be added, and plays in a session with no note', async () => {
    const user = renderBuilder();

    await user.click(
      screen.getByRole('button', { name: 'Add a Missing Vowels round' }),
    );

    expect(
      screen.getByRole('region', { name: 'Round 2: Missing Vowels' }),
    ).not.toHaveTextContent("Can't be played");
  });

  it('can start a session when only its rounds have Ready questions', () => {
    trpc.games.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'game-1',
        name: 'Friday night',
        rounds: [
          { type: 'CONNECTIONS', questions: [yak] },
          { type: 'MISSING_VOWELS', questions: [heron] },
        ],
      },
    });
    renderBuilder();

    expect(screen.getByRole('button', { name: 'Start session' })).toBeEnabled();
  });

  it('takes Missing Vowels questions from the bank, and saves with them', async () => {
    const user = renderBuilder();

    await user.click(
      screen.getByRole('button', { name: 'Add a Missing Vowels round' }),
    );
    const round2 = screen.getByRole('region', {
      name: 'Round 2: Missing Vowels',
    });
    await user.click(
      within(round2).getByRole('button', { name: 'Add from bank' }),
    );
    const picker = within(round2).getByRole('list', {
      name: 'Questions in your bank',
    });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Add Quiet Heron']);

    await user.click(within(picker).getByRole('button'));
    await autosave();

    expect(saveGame).toHaveBeenLastCalledWith({
      id: 'game-1',
      name: 'Friday night',
      rounds: [
        { type: 'CONNECTIONS', questionIds: ['q-otter', 'q-yak'] },
        { type: 'MISSING_VOWELS', questionIds: ['q-heron'] },
      ],
    });
  });
});

describe('a Connecting Wall round', () => {
  const wall = {
    ...question('q-wall', 'Sleepy Lynx'),
    roundType: 'WALL' as const,
  };

  it("can be added, noting it can't be played in a session yet", async () => {
    trpc.questions.list.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: [wall, toucan, otter, yak],
    });
    const user = renderBuilder();

    await user.click(
      screen.getByRole('button', { name: 'Add a Connecting Wall round' }),
    );

    expect(
      screen.getByRole('region', { name: 'Round 2: Connecting Wall' }),
    ).toHaveTextContent("Can't be played in a session yet");
    expect(
      screen.getByRole('region', { name: 'Round 1: Connections' }),
    ).not.toHaveTextContent("Can't be played");
  });

  it("can't start a session when only its rounds have Ready questions", () => {
    trpc.games.get.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'game-1',
        name: 'Friday night',
        rounds: [
          { type: 'CONNECTIONS', questions: [yak] },
          { type: 'WALL', questions: [wall] },
        ],
      },
    });
    renderBuilder();

    expect(
      screen.getByRole('button', { name: 'Start session' }),
    ).toBeDisabled();
  });
});
