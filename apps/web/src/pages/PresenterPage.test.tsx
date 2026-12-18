import { StrictMode } from 'react';
import {
  act as settle,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_DEFAULT_SETTINGS,
  SCREENS_VERSION,
  currentPlay,
  initialState,
  reduce,
  type HostAction,
  type PlayState,
  type SessionState,
} from 'game';
import PresenterPage from './PresenterPage';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  sessions: {
    get: { useQuery: vi.fn() },
    act: { useMutation: vi.fn() },
    reopen: { useMutation: vi.fn() },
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
    { type: 'CONNECTIONS' as const, questions: [question('q3')] },
  ],
};

const teams = [
  { id: 't-owls', name: 'Owls' },
  { id: 't-larks', name: 'Larks' },
];
/** A round of one Sequence, played in place of the snapshot above. */
const sequences = {
  rounds: [
    {
      type: 'SEQUENCES' as const,
      questions: [
        {
          id: 's1',
          codename: 'Codename s1',
          roundType: 'SEQUENCES' as const,
          content: {
            clues: [text('Mercury'), text('Venus'), text('Earth')],
            fourthItem: text('Mars'),
            rule: 'Planets in order from the Sun',
            explanation: 'Accept the Red Planet',
          },
        },
      ],
    },
  ],
};

/** A round of one Missing Vowels category, played in place of the others. */
const missingVowels = {
  rounds: [
    {
      type: 'MISSING_VOWELS' as const,
      questions: [
        {
          id: 'mv1',
          codename: 'Codename mv1',
          roundType: 'MISSING_VOWELS' as const,
          content: {
            category: 'Planets',
            phrases: [
              { text: 'Mercury', puzzle: 'MRC RY' },
              { text: 'Venus', puzzle: 'VN S' },
              { text: 'Jupiter', puzzle: 'JP TR' },
            ],
            explanation: 'Only the ones with Roman gods',
          },
        },
      ],
    },
  ],
};

const wallGroup = (connection: string, ...clues: string[]) => ({
  clues: clues.map(text),
  connection,
  explanation: `Explaining ${connection}`,
});

/**
 * A round of one wall, played in place of the others, laid out column by
 * column: group g's tiles are at places g, g + 4, g + 8 and g + 12.
 */
const wall = {
  rounds: [
    {
      type: 'WALL' as const,
      questions: [
        {
          id: 'w1',
          codename: 'Codename w1',
          roundType: 'WALL' as const,
          content: {
            groups: [
              wallGroup('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
              wallGroup('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
              wallGroup('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
              wallGroup('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
            ],
          },
          layout: Array.from({ length: 16 }, (_, place) => ({
            group: place % 4,
            clue: Math.floor(place / 4),
          })),
        },
      ],
    },
  ],
};

/** The session's Snapshot: the Connections one, unless a test says. */
let playing:
  typeof snapshot | typeof sequences | typeof missingVowels | typeof wall =
  snapshot;

/** The session's settings: Custom's defaults, unless a test says. */
let settings = CUSTOM_DEFAULT_SETTINGS;

const start = () => initialState(playing, teams);

/** What differs from the start, in the state or its question's own play. */
type Shown = Partial<SessionState> & {
  play?:
    | Partial<PlayState<'CONNECTIONS'>>
    | Partial<PlayState<'SEQUENCES'>>
    | Partial<PlayState<'MISSING_VOWELS'>>
    | Partial<PlayState<'WALL'>>;
};

/** The actions sent, each of which carries a key of its own besides. */
const act = vi.fn();
const keys: string[] = [];
const newAudienceIdentifier = vi.fn();

/** A saved state by its sequence. What's shown first is on 0. */
const saved = ({ play, ...shown }: Shown, sequence: number) => {
  const state = { ...start(), ...shown };
  const progress = state.progress.map((questions, round) =>
    questions.map((question, index) =>
      round === state.round && index === state.question
        ? { ...question, play: { ...currentPlay(state), ...play } }
        : question,
    ),
  );
  return {
    state: { ...state, progress },
    sequence,
    version: SCREENS_VERSION,
  };
};
/** A reply no newer than what's shown, for tests only of what's sent. */
const noNews = saved({}, 0);

/** The session as `get` reads it, once it's asked to: not while disabled. */
function showing(state: Shown) {
  const read = {
    isPending: false,
    isError: false,
    data: {
      id: 'session-1',
      audienceIdentifier: 'frosty-toucan',
      gameId: 'game-1',
      gameName: 'Friday night',
      settings,
      snapshot: playing,
      ...saved(state, 0),
    },
  };
  const unread = { isPending: true, isError: false, failureCount: 0 };
  trpc.sessions.get.useQuery.mockImplementation(
    (_input: unknown, options?: { enabled?: boolean }) =>
      options?.enabled === false ? unread : read,
  );
}

/** Asking the server to pause a running timer as the page opens. */
const reopen = vi.fn();

/** How that's gone: answered, not paused, unless said. */
const reopening = (shown: object) =>
  trpc.sessions.reopen.useMutation.mockReturnValue({
    mutate: reopen,
    isPending: false,
    isSuccess: true,
    isError: false,
    data: { paused: false },
    error: null,
    failureCount: 0,
    ...shown,
  });

/** What its subscription to updates gives it, connected unless said. */
const subscription = (shown: object) =>
  trpc.sessions.updates.useSubscription.mockReturnValue({
    status: 'pending',
    data: undefined,
    error: null,
    reset: vi.fn(),
    ...shown,
  });

const refusedAs = (code: string, message = 'No.') =>
  TRPCClientError.from<never>({
    error: { message, code: -32600, data: { code } },
  } as never);

beforeEach(() => {
  vi.clearAllMocks();
  playing = snapshot;
  settings = CUSTOM_DEFAULT_SETTINGS;
  keys.length = 0;
  trpc.useUtils.mockReturnValue({
    sessions: { get: { invalidate: vi.fn() } },
  });
  subscription({});
  trpc.sessions.act.useMutation.mockReturnValue({
    mutateAsync: ({ key, ...input }: { key: string }) => {
      keys.push(key);
      return act(input);
    },
    isPending: false,
  });
  trpc.sessions.newAudienceIdentifier.useMutation.mockReturnValue({
    mutateAsync: newAudienceIdentifier,
    isPending: false,
  });
  reopening({});
  showing({});
});

const Page = () => (
  <MemoryRouter initialEntries={['/sessions/session-1']}>
    <Routes>
      <Route path="/sessions/:sessionId" element={<PresenterPage />} />
    </Routes>
  </MemoryRouter>
);

async function renderPresenter({ uncover = true } = {}) {
  const user = userEvent.setup();
  render(<Page />);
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
    showing({ play: { cluesRevealed: 2 } });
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
    const steps: [Shown, string][] = [
      [{}, 'Reveal clue 1'],
      [{ play: { cluesRevealed: 1 } }, 'Reveal clue 2'],
      [{ play: { cluesRevealed: 3 } }, 'Reveal clue 4'],
      [{ play: { cluesRevealed: 4 } }, 'Reveal connection'],
      [
        { play: { cluesRevealed: 4, connectionRevealed: true } },
        'Next question',
      ],
    ];
    for (const [state, label] of steps) {
      showing(state);
      await renderPresenter();
      expect(main(label)).toBeEnabled();
      cleanup();
    }
  });

  it('says the main step moves into the next round at the end of one', async () => {
    act.mockResolvedValue(noNews);
    showing({
      question: 1,
      play: { cluesRevealed: 4, connectionRevealed: true },
    });
    const user = await renderPresenter();

    await user.click(main('Next round'));

    expect(act).toHaveBeenLastCalledWith({
      id: 'session-1',
      action: { type: 'NEXT_QUESTION' },
    });
  });

  it('sends the main step, and shows the state the server returns', async () => {
    act.mockResolvedValue(saved({ play: { cluesRevealed: 1 } }, 1));
    const user = await renderPresenter();

    await user.click(main('Reveal clue 1'));

    expect(act).toHaveBeenCalledWith({
      id: 'session-1',
      action: { type: 'REVEAL_CLUE' },
    });
    expect(clues()[0]).toHaveTextContent(/Mercury.*Revealed/);
    expect(main('Reveal clue 2')).toBeEnabled();
  });

  it('shows the next clue, or hides the latest, from the clues themselves', async () => {
    act.mockResolvedValue(noNews);
    showing({ play: { cluesRevealed: 2 } });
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
    act.mockResolvedValue(noNews);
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
    act.mockResolvedValue(noNews);
    showing({ play: { connectionRevealed: true } });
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
      refusedAs('BAD_REQUEST', 'Every clue is already revealed.'),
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

  it('opens the audience screen in a new tab', async () => {
    await renderPresenter({ uncover: false });

    const open = within(
      screen.getByRole('region', { name: 'Audience view' }),
    ).getByRole('link', { name: 'Open audience screen in a new tab' });
    expect(open).toHaveAttribute(
      'href',
      `${window.location.origin}/watch/frosty-toucan`,
    );
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    expect(open).toHaveAttribute('title', 'Open audience screen in a new tab');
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
    expect(link).toHaveTextContent('brave-narwhal');
    expect(link).not.toHaveTextContent('frosty-toucan');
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
    const link = screen.getByRole('region', { name: 'Audience view' });
    const serverTime = Date.now();

    settle(() =>
      onData({ ...saved({ play: { cluesRevealed: 1 } }, 1), serverTime }),
    );
    expect(clues()[0]).toHaveTextContent(/Mercury.*Revealed/);
    expect(link).toHaveTextContent('frosty-toucan');
    settle(() =>
      onData({
        audienceIdentifier: 'brave-narwhal',
        serverTime,
        version: SCREENS_VERSION,
      }),
    );
    expect(link).toHaveTextContent('brave-narwhal');
    expect(clues()[0]).toHaveTextContent(/Mercury.*Revealed/);
  });

  /** The state once the actions given are taken. */
  const after = (...actions: HostAction[]) =>
    reduce(
      snapshot,
      CUSTOM_DEFAULT_SETTINGS,
      teams,
      actions.map((action, index) => ({
        action,
        at: 0,
        sequence: index + 1,
      })),
    );
  const next: HostAction = { type: 'NEXT_QUESTION' };
  const skip: HostAction = { type: 'SKIP_QUESTION' };
  const finish: HostAction = { type: 'FINISH' };
  const everythingOut: HostAction[] = [
    ...Array<HostAction>(4).fill({ type: 'REVEAL_CLUE' }),
    { type: 'REVEAL_CONNECTION' },
  ];

  describe('navigation', () => {
    const round = (name: string) =>
      within(screen.getByRole('list', { name })).getAllByRole('listitem');

    it('lists every round and question by codename, with its status, even while covered', async () => {
      showing(
        after(skip, next, { type: 'GO_TO_QUESTION', round: 0, question: 1 }),
      );
      await renderPresenter({ uncover: false });

      expect(
        round('Round 1: Connections').map((item) => item.textContent),
      ).toEqual([
        expect.stringMatching(/Question 1.*Codename q1.*Skipped/),
        expect.stringMatching(/Question 2.*Codename q2.*Now/),
      ]);
      expect(
        round('Round 2: Connections').map((item) => item.textContent),
      ).toEqual([expect.stringMatching(/Question 1.*Codename q3.*Completed/)]);
      cleanup();

      showing({});
      await renderPresenter({ uncover: false });
      expect(round('Round 2: Connections')[0]).toHaveTextContent('Not reached');
    });

    it('goes to a question pressed, but not the one play is on', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();

      expect(main(/Codename q1/)).toBeDisabled();
      await user.click(main(/Codename q3/));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'GO_TO_QUESTION', round: 1, question: 0 },
      });
    });

    it('shows a question returned to as it was left', async () => {
      showing(
        after({ type: 'REVEAL_CLUE' }, next, {
          type: 'GO_TO_QUESTION',
          round: 0,
          question: 0,
        }),
      );
      await renderPresenter();

      expect(clues()[0]).toHaveTextContent(/Mercury.*Revealed/);
      expect(clues()[1]).toHaveTextContent(/Venus.*Hidden/);
    });

    it('skips a question, unless it is the last', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();

      await user.click(main('Skip'));
      expect(act).toHaveBeenLastCalledWith({ id: 'session-1', action: skip });
      cleanup();

      showing(after(next, next));
      await renderPresenter();
      expect(main('Skip')).toBeDisabled();
    });
  });

  describe('a dropped connection', () => {
    const dropped = { status: 'connecting', error: new Error('Dropped') };
    const banner = () => screen.queryByText('Reconnecting, controls paused');
    /** Everything that can be pressed, by name. */
    const pressable = () =>
      screen
        .getAllByRole('button')
        .filter((button) => !(button as HTMLButtonElement).disabled)
        .map((button) => button.textContent);

    it('says so, pausing every control that reaches the server, and keeps the session shown', async () => {
      showing(
        after({ type: 'REVEAL_CLUE' }, { type: 'START_TIMER' }, next, {
          type: 'AWARD_POINTS',
          teamId: 't-owls',
          points: 7,
        }),
      );
      subscription(dropped);
      await renderPresenter();
      await userEvent.type(
        screen.getByRole('spinbutton', { name: 'Seconds left' }),
        '30',
      );
      await userEvent.type(
        screen.getByRole('spinbutton', { name: 'Correction for Owls' }),
        '1',
      );

      expect(banner()).toBeVisible();
      expect(pressable()).toEqual([
        'Hide screen',
        expect.stringMatching(/Copy link/),
      ]);
      expect(screen.getByText('Mercury')).toBeVisible();
      expect(screen.getByRole('region', { name: 'Scores' })).toHaveTextContent(
        '7',
      );
    });

    it('gives the controls back once it is made again', async () => {
      subscription(dropped);
      const { rerender } = render(<Page />);
      expect(banner()).toBeVisible();

      subscription({ data: { ...saved({}, 0), serverTime: Date.now() } });
      rerender(<Page />);

      expect(banner()).not.toBeInTheDocument();
      expect(main('End session early')).toBeEnabled();
    });

    it('offers a reload, controls paused, once the server refuses it', async () => {
      const reload = vi.fn();
      vi.stubGlobal('location', { origin: 'http://localhost:3000', reload });
      subscription({ status: 'error', error: refusedAs('UNAUTHORIZED') });
      await renderPresenter();

      expect(
        screen.getByText(/This page has stopped following the session/),
      ).toBeVisible();
      expect(main('Reveal clue 1')).toBeDisabled();
      fireEvent.click(main('Reload'));
      expect(reload).toHaveBeenCalledOnce();
      vi.unstubAllGlobals();
    });

    it('never flashes while the page first connects', async () => {
      subscription({ status: 'connecting' });
      await renderPresenter();

      expect(banner()).not.toBeInTheDocument();
      expect(main('Reveal clue 1')).toBeEnabled();
    });

    it('sends an action with no answer again, with its key, until it is answered', async () => {
      vi.useFakeTimers();
      act.mockRejectedValueOnce(new Error('Failed to fetch'));
      act.mockResolvedValue(saved({ play: { cluesRevealed: 1 } }, 1));
      render(<Page />);
      fireEvent.click(main('Show clues and answers'));

      fireEvent.click(main('Reveal clue 1'));
      await settle(() => vi.advanceTimersByTimeAsync(0));
      expect(banner()).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(main('Skip')).toBeDisabled();
      await settle(() => vi.advanceTimersByTimeAsync(1_000));

      expect(act.mock.calls.map(([sent]) => sent.action)).toEqual([
        { type: 'REVEAL_CLUE' },
        { type: 'REVEAL_CLUE' },
      ]);
      expect(keys[1]).toBe(keys[0]);
      expect(banner()).not.toBeInTheDocument();
      expect(main('Reveal clue 2')).toBeEnabled();
      vi.useRealTimers();
    });

    it('pauses the finish dialog, saying so there, but lets it close', async () => {
      const { rerender } = render(<Page />);
      fireEvent.click(main('End session early'));

      subscription(dropped);
      rerender(<Page />);

      const dialog = within(screen.getByRole('dialog'));
      // And nowhere else, as the page behind it can't be read
      expect(dialog.getByText('Reconnecting, controls paused')).toBe(banner());
      expect(main('End session')).toBeDisabled();
      fireEvent.click(main('Cancel'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(banner()).toBeVisible();
    });

    it('pauses making a new audience link already being asked about', async () => {
      const { rerender } = render(<Page />);
      fireEvent.click(main('New link'));

      subscription(dropped);
      rerender(<Page />);

      expect(main('Make a new link')).toBeDisabled();
    });
  });

  describe('reopening', () => {
    const waiting = { isPending: true, isSuccess: false, data: undefined };

    it('asks the server to pause a running timer once, as the page opens, and never on reconnecting', () => {
      const { rerender } = render(
        <StrictMode>
          <Page />
        </StrictMode>,
      );
      expect(reopen.mock.calls).toEqual([[{ id: 'session-1' }]]);

      subscription({ status: 'connecting', error: new Error('Dropped') });
      rerender(
        <StrictMode>
          <Page />
        </StrictMode>,
      );
      subscription({ data: { ...saved({}, 0), serverTime: Date.now() } });
      rerender(
        <StrictMode>
          <Page />
        </StrictMode>,
      );

      expect(reopen).toHaveBeenCalledOnce();
    });

    it('reads the session only once that is answered, so it shows any pause', () => {
      reopening(waiting);
      const { rerender } = render(<Page />);
      expect(screen.getByText('Loading…')).toBeInTheDocument();
      expect(trpc.sessions.get.useQuery.mock.lastCall![1].enabled).toBe(false);

      reopening({ ...waiting, failureCount: 1 });
      rerender(<Page />);
      expect(screen.getByText(/Can't reach the server/)).toBeInTheDocument();

      reopening({});
      rerender(<Page />);
      expect(
        screen.getByRole('heading', { name: 'Quizmaster view' }),
      ).toBeInTheDocument();
    });

    it('reads it all the same once asking is given up', () => {
      reopening({
        isSuccess: false,
        isError: true,
        data: undefined,
        error: refusedAs('INTERNAL_SERVER_ERROR'),
      });
      render(<Page />);

      expect(
        screen.getByRole('heading', { name: 'Quizmaster view' }),
      ).toBeInTheDocument();
    });

    it('keeps trying while the server cannot be reached', () => {
      render(<Page />);
      const { retry } = trpc.sessions.reopen.useMutation.mock.lastCall![0];

      expect(retry(99, new Error('Failed to fetch'))).toBe(true);
      expect(retry(0, refusedAs('NOT_FOUND'))).toBe(false);
    });

    it('says by the timer that it paused as the page reopened, until the timer next starts', async () => {
      const paused = {
        durationMs: 40_000,
        remainingMs: 25_000,
        startedAt: null,
      };
      showing({ timer: paused, timerShown: true });
      reopening({ data: { paused: true } });
      act.mockResolvedValue(
        saved(
          { timer: { ...paused, startedAt: Date.now() }, timerShown: true },
          1,
        ),
      );
      const user = await renderPresenter();
      const region = within(screen.getByRole('region', { name: 'Timer' }));
      expect(region.getByText('Paused when this page reopened')).toBeVisible();

      await user.click(region.getByRole('button', { name: 'Resume' }));

      expect(
        region.queryByText('Paused when this page reopened'),
      ).not.toBeInTheDocument();
    });

    it('says nothing of it when nothing was paused', async () => {
      await renderPresenter();

      expect(
        screen.queryByText('Paused when this page reopened'),
      ).not.toBeInTheDocument();
    });
  });

  describe('reading the session', () => {
    const reading = (shown: object) =>
      trpc.sessions.get.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: undefined,
        error: null,
        failureCount: 0,
        ...shown,
      });
    const failed = (error: unknown) => ({ isError: true, error });

    it('says there is no such session only when the server does', async () => {
      reading(failed(refusedAs('NOT_FOUND')));
      const { rerender } = render(<Page />);
      expect(screen.getByText(/No such session/)).toBeInTheDocument();

      reading(failed(refusedAs('INTERNAL_SERVER_ERROR', 'It broke.')));
      rerender(<Page />);
      expect(screen.queryByText(/No such session/)).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('It broke.');
    });

    it('keeps trying while the server cannot be reached, and says so', async () => {
      reading({ isPending: true, failureCount: 1 });
      render(<Page />);
      expect(screen.getByText(/Can't reach the server/)).toBeInTheDocument();

      const { retry } = trpc.sessions.get.useQuery.mock.lastCall![1];
      expect(retry(99, new Error('Failed to fetch'))).toBe(true);
      expect(retry(0, refusedAs('NOT_FOUND'))).toBe(false);
      expect(retry(0, refusedAs('INTERNAL_SERVER_ERROR'))).toBe(true);
      expect(retry(3, refusedAs('INTERNAL_SERVER_ERROR'))).toBe(false);
    });

    it('keeps the session shown when reading it again fails', async () => {
      const { rerender } = render(<Page />);
      const { data } = trpc.sessions.get.useQuery();

      reading({ data, ...failed(refusedAs('INTERNAL_SERVER_ERROR')) });
      rerender(<Page />);

      expect(
        screen.getByRole('heading', { name: 'Quizmaster view' }),
      ).toBeInTheDocument();
    });
  });

  describe('once the server is newer than the page, or older', () => {
    const reload = vi.fn();
    const notice = /This page has been updated/;

    beforeEach(() => {
      vi.useFakeTimers();
      reload.mockClear();
      vi.stubGlobal('location', { origin: 'http://localhost:3000', reload });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it('offers to reload, controls paused, keeping what it can read', async () => {
      await settle(() => vi.advanceTimersByTimeAsync(60_000));
      subscription({ data: { state: 'unknown', version: 'another' } });
      render(<Page />);
      fireEvent.click(main('Show clues and answers'));

      expect(screen.getByText(notice)).toBeVisible();
      expect(screen.getByText('Mercury')).toBeVisible();
      expect(main('Reveal clue 1')).toBeDisabled();
      expect(reload).not.toHaveBeenCalled();
      fireEvent.click(main('Reload'));
      expect(reload).toHaveBeenCalledOnce();
    });

    it('offers it only once the page has been open a minute', async () => {
      subscription({ data: { state: 'unknown', version: 'another' } });
      render(<Page />);

      expect(main('Reload')).toBeDisabled();
      await settle(() => vi.advanceTimersByTimeAsync(59_999));
      expect(main('Reload')).toBeDisabled();
      await settle(() => vi.advanceTimersByTimeAsync(1));
      expect(main('Reload')).toBeEnabled();
    });

    it('offers it instead of a session it cannot read', async () => {
      trpc.sessions.get.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: { id: 'session-1', state: 'unknown', version: 'another' },
      });
      render(<Page />);

      expect(screen.getByText(notice)).toBeVisible();
      expect(
        screen.queryByRole('heading', { name: 'Quizmaster view' }),
      ).not.toBeInTheDocument();
    });

    it('keeps the session shown when only reading it again gives one', async () => {
      const { rerender } = render(<Page />);
      trpc.sessions.get.useQuery.mockReturnValue({
        isPending: false,
        isError: false,
        data: { id: 'session-1', state: 'unknown', version: 'another' },
      });
      rerender(<Page />);

      expect(
        screen.getByRole('heading', { name: 'Quizmaster view' }),
      ).toBeInTheDocument();
    });
  });

  describe('finishing', () => {
    it('finishes from the main button after the last question, once the host confirms', async () => {
      act.mockResolvedValue({
        state: after(next, next, finish),
        sequence: 1,
        version: SCREENS_VERSION,
      });
      showing(after(next, next, ...everythingOut));
      const user = await renderPresenter();

      // A press too many on "Reveal connection" lands here, so it only asks
      await user.click(main('Finish'));
      expect(act).not.toHaveBeenCalled();
      await user.click(
        within(
          screen.getByRole('dialog', { name: 'Finish the session?' }),
        ).getByRole('button', { name: 'Finish session' }),
      );

      expect(act).toHaveBeenCalledExactlyOnceWith({
        id: 'session-1',
        action: finish,
      });
      expect(
        screen.getByRole('heading', { name: 'Final scores' }),
      ).toBeInTheDocument();
    });

    it('ends the session early once the host confirms, even while covered', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter({ uncover: false });

      await user.click(main('End session early'));
      expect(act).not.toHaveBeenCalled();
      const confirming = within(
        screen.getByRole('dialog', { name: 'End the session early?' }),
      );
      expect(
        confirming.getByText(/2 questions haven't been reached/),
      ).toBeInTheDocument();
      await user.click(confirming.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(act).not.toHaveBeenCalled();

      await user.click(main('End session early'));
      await user.click(main('End session'));
      expect(act).toHaveBeenCalledExactlyOnceWith({
        id: 'session-1',
        action: finish,
      });
    });

    it("can't be cancelled while it's being saved, and says in the dialog if it fails", async () => {
      let fail = () => {};
      act.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = () => reject(refusedAs('BAD_REQUEST'));
        }),
      );
      const user = await renderPresenter();
      await user.click(main('End session early'));
      const dialog = screen.getByRole('dialog');
      const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
      const escape = () =>
        fireEvent(dialog, new Event('cancel', { cancelable: true }));

      await user.click(main('End session'));
      expect(cancel).toBeDisabled();
      expect(main('End session')).toBeDisabled();
      escape();
      expect(dialog).toBeInTheDocument();
      await settle(async () => fail());

      expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      // Then it can be tried again, or left
      expect(main('End session')).toBeEnabled();
      escape();
      expect(dialog).not.toBeInTheDocument();
    });

    it("can't be asked for while another action is being saved, whose failure it would hide", async () => {
      let fail = () => {};
      act.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = () => reject(refusedAs('BAD_REQUEST'));
        }),
      );
      const user = await renderPresenter();

      await user.click(main('Reveal clue 1'));
      expect(main('End session early')).toBeDisabled();
      await settle(async () => fail());

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(main('End session early')).toBeEnabled();
    });

    it('leaves the focus on the button that asked, for the dialog to give back', async () => {
      await renderPresenter();

      // As in Safari, where clicking a button doesn't focus it
      fireEvent.click(main('End session early'));
      expect(main('End session early')).toHaveFocus();

      cleanup();
      showing(after(next, next, ...everythingOut));
      await renderPresenter();
      fireEvent.click(main('Finish'));
      expect(main('Finish')).toHaveFocus();
    });

    it("doesn't repeat in the dialog why an earlier action failed", async () => {
      act.mockRejectedValueOnce(refusedAs('BAD_REQUEST'));
      const user = await renderPresenter();
      await user.click(main('Reveal clue 1'));
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      await user.click(main('End session early'));

      expect(
        within(screen.getByRole('dialog')).queryByRole('alert'),
      ).not.toBeInTheDocument();
    });

    it('says so when finishing after the last question leaves one unreached', async () => {
      showing(
        after(
          { type: 'GO_TO_QUESTION', round: 1, question: 0 },
          ...everythingOut,
        ),
      );
      const user = await renderPresenter();

      await user.click(main('Finish'));

      expect(act).not.toHaveBeenCalled();
      expect(
        screen.getByRole('dialog', { name: 'End the session early?' }),
      ).toHaveTextContent("1 question hasn't been reached");
    });

    it('can finish from an earlier question once every one was reached', async () => {
      showing(
        after(next, next, { type: 'GO_TO_QUESTION', round: 0, question: 0 }),
      );
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();

      await user.click(main('Finish session'));
      expect(act).not.toHaveBeenCalled();
      await user.click(
        within(
          screen.getByRole('dialog', { name: 'Finish the session?' }),
        ).getByRole('button', { name: 'Finish session' }),
      );

      expect(act).toHaveBeenCalledExactlyOnceWith({
        id: 'session-1',
        action: finish,
      });
    });

    it('shows a finished session its final scores, with nothing left to do', async () => {
      showing(
        after(
          { type: 'AWARD_POINTS', teamId: 't-owls', points: 7 },
          skip,
          finish,
        ),
      );
      await renderPresenter({ uncover: false });

      expect(screen.getByText(/Ended early/)).toBeInTheDocument();
      expect(
        within(screen.getByRole('region', { name: 'Final scores' }))
          .getAllByRole('listitem')
          .map((team) => team.textContent),
      ).toEqual(['Owls7', 'Larks0']);
      expect(
        screen.getByRole('list', { name: 'Round 1: Connections' }),
      ).toHaveTextContent(/q1.*Skipped.*q2.*Completed/);
      expect(screen.getByText('frosty-toucan')).toBeInTheDocument();
      // Only the audience link's own controls are left
      expect(
        screen.getAllByRole('button').map((button) => button.textContent),
      ).toEqual([expect.stringMatching(/Copy link/), 'New link']);
      expect(screen.queryByRole('timer')).not.toBeInTheDocument();
      expect(screen.getByText(/To play it again/)).toBeInTheDocument();
    });

    it('says when a finished session was completed', async () => {
      showing(after(next, next, finish));
      await renderPresenter({ uncover: false });

      expect(screen.getByText(/Completed/, { selector: 'p' })).toBeVisible();
    });
  });

  describe('scores', () => {
    const team = (name: string) =>
      within(screen.getByRole('region', { name: 'Scores' })).getByRole(
        'group',
        { name },
      );
    const button = (teamName: string, name: string | RegExp) =>
      within(team(teamName)).getByRole('button', { name });

    it("shows each team's score, even while covered", async () => {
      showing({
        teams: [
          { ...teams[0]!, score: 5 },
          { ...teams[1]!, score: 2 },
        ],
      });
      await renderPresenter({ uncover: false });

      expect(team('Owls')).toHaveTextContent('5');
      expect(team('Larks')).toHaveTextContent('2');
    });

    it("judges a team's answer right, for the points the clues showing give", async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { cluesRevealed: 2 } });
      const user = await renderPresenter();

      await user.click(button('Larks', /Right/));

      expect(button('Larks', /Right/)).toHaveTextContent('+3');
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: true },
      });
    });

    it("judges a team's answer wrong", async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { cluesRevealed: 1 } });
      const user = await renderPresenter();

      await user.click(button('Owls', 'Wrong'));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'JUDGE_ANSWER', teamId: 't-owls', correct: false },
      });
    });

    it('offers judging only as the rules allow', async () => {
      showing({});
      await renderPresenter();
      expect(button('Owls', /Right/)).toBeDisabled();
      expect(button('Owls', 'Wrong')).toBeDisabled();
      cleanup();

      showing({
        play: {
          cluesRevealed: 2,
          verdicts: [{ teamId: 't-owls', correct: false, points: 0 }],
        },
      });
      await renderPresenter();
      expect(button('Owls', /Right/)).toBeDisabled();
      expect(button('Larks', /Right/)).toBeEnabled();
      expect(team('Owls')).toHaveTextContent(/Wrong this question/);
      cleanup();

      showing({
        play: {
          cluesRevealed: 2,
          verdicts: [{ teamId: 't-larks', correct: true, points: 3 }],
        },
      });
      await renderPresenter();
      expect(button('Owls', /Right/)).toBeDisabled();
      expect(button('Owls', 'Wrong')).toBeDisabled();
      expect(team('Larks')).toHaveTextContent(/Right this question, \+3/);
      expect(button('Owls', 'Award')).toBeEnabled();
    });

    it('awards points by hand', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();
      const points = within(team('Larks')).getByRole('spinbutton', {
        name: 'Points for Larks',
      });

      await user.clear(points);
      await user.type(points, '2');
      await user.click(button('Larks', 'Award'));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'AWARD_POINTS', teamId: 't-larks', points: 2 },
      });
    });

    it('corrects a score by hand, taking points away too', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();
      const points = within(team('Larks')).getByRole('spinbutton', {
        name: 'Correction for Larks',
      });
      expect(button('Larks', 'Make correction')).toBeDisabled();

      await user.type(points, '0');
      expect(button('Larks', 'Make correction')).toBeDisabled();
      await user.clear(points);
      await user.type(points, '-2');
      await user.click(button('Larks', 'Make correction'));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'CORRECT_SCORE', teamId: 't-larks', points: -2 },
      });
    });

    const decisions = () =>
      within(
        screen.getByRole('list', { name: 'Recent scoring decisions' }),
      ).getAllByRole('listitem');

    it('undoes the latest decision, listed beside it', async () => {
      act.mockResolvedValue(noNews);
      showing({
        decisions: [
          {
            type: 'JUDGE_ANSWER',
            correct: true,
            teamId: 't-larks',
            points: 3,
            round: 0,
            question: 0,
            sequence: 7,
          },
        ],
      });
      const user = await renderPresenter({ uncover: false });

      expect(decisions()).toHaveLength(1);
      await user.click(screen.getByRole('button', { name: 'Undo' }));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'UNDO', decision: 7 },
      });
    });

    it('offers no undo while there is nothing to void', async () => {
      await renderPresenter();

      expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
      expect(
        screen.queryByRole('list', { name: 'Recent scoring decisions' }),
      ).not.toBeInTheDocument();
    });

    it('lists the last 5 decisions, newest first, each with its team, points and question', async () => {
      const on = (question: number, sequence: number) => ({
        round: 0,
        question,
        sequence,
      });
      showing({
        question: 1,
        decisions: [
          { type: 'AWARD_POINTS', teamId: 't-owls', points: 9, ...on(0, 1) },
          {
            type: 'JUDGE_ANSWER',
            correct: false,
            teamId: 't-owls',
            points: 0,
            ...on(0, 2),
          },
          {
            type: 'JUDGE_ANSWER',
            correct: true,
            teamId: 't-larks',
            points: 3,
            ...on(0, 3),
          },
          { type: 'AWARD_POINTS', teamId: 't-owls', points: 2, ...on(1, 4) },
          { type: 'CORRECT_SCORE', teamId: 't-larks', points: -1, ...on(1, 5) },
          { type: 'CORRECT_SCORE', teamId: 't-owls', points: 4, ...on(1, 6) },
        ],
      });
      await renderPresenter();

      expect(decisions().map((decision) => decision.textContent)).toEqual([
        'Owls: correction, +4 · Round 1, question 2',
        'Larks: correction, −1 · Round 1, question 2',
        'Owls: award, +2 · Round 1, question 2',
        'Larks: right, +3 · Round 1, question 1',
        'Owls: wrong, 0 · Round 1, question 1',
      ]);
    });

    it('works the same for one cooperative team', async () => {
      act.mockResolvedValue(noNews);
      showing({
        play: { cluesRevealed: 4 },
        teams: [{ id: 't-all', name: 'Everyone', score: 0 }],
      });
      const user = await renderPresenter();

      await user.click(button('Everyone', /Right/));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'JUDGE_ANSWER', teamId: 't-all', correct: true },
      });
    });
  });

  describe('the timer', () => {
    const serverTime = Date.parse('2026-12-16T20:00:00Z');
    const timer = { durationMs: 40_000, remainingMs: 40_000, startedAt: null };
    const running = { ...timer, startedAt: serverTime };
    const region = () => within(screen.getByRole('region', { name: 'Timer' }));
    const shownTime = () => region().getByRole('timer').textContent;
    const control = (name: string) => region().getByRole('button', { name });
    const timeUp = { id: 'session-1', action: { type: 'TIME_UP' } };

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Lets time pass, and whatever was sent in it settle. */
    const pass = (ms: number) => settle(() => vi.advanceTimersByTimeAsync(ms));

    /** The presenter with its clock `fast` ms ahead of the server's. */
    function timing(state: Shown, fast = 0) {
      vi.useFakeTimers({ now: serverTime + fast });
      showing(state);
      render(
        <StrictMode>
          <Page />
        </StrictMode>,
      );
      const { onData } =
        trpc.sessions.updates.useSubscription.mock.calls.at(-1)![1];
      settle(() => onData({ ...saved(state, 0), serverTime }));
    }

    it('waits at 40 seconds for the host to start it, even while covered', async () => {
      act.mockResolvedValue(noNews);
      timing({ timer });

      expect(shownTime()).toBe('0:40');
      expect(control('Reset')).toBeDisabled();
      fireEvent.click(control('Start'));
      await pass(0);

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'START_TIMER' },
      });
    });

    it("counts down by the server's clock, whatever this screen's says", async () => {
      for (const fast of [0, 7 * 60_000, -7 * 60_000]) {
        timing({ timer: running, timerShown: true }, fast);

        await pass(15_000);
        expect(shownTime()).toBe('0:25');
        cleanup();
      }
    });

    it('pauses while running, and resumes or resets while paused', async () => {
      act.mockResolvedValue(noNews);
      timing({ timer: running, timerShown: true });
      fireEvent.click(control('Pause'));
      await pass(0);
      expect(act.mock.lastCall![0].action).toEqual({ type: 'PAUSE_TIMER' });
      cleanup();

      timing({ timer: { ...timer, remainingMs: 12_000 }, timerShown: true });
      expect(shownTime()).toBe('0:12');
      fireEvent.click(control('Resume'));
      await pass(0);
      expect(act.mock.lastCall![0].action).toEqual({ type: 'START_TIMER' });
      fireEvent.click(control('Reset'));
      await pass(0);
      expect(act.mock.lastCall![0].action).toEqual({ type: 'RESET_TIMER' });
    });

    it('sets the seconds left, from 1 to 600', async () => {
      act.mockResolvedValue(noNews);
      timing({ timer });
      const seconds = region().getByRole('spinbutton', {
        name: 'Seconds left',
      });
      expect(control('Set')).toBeDisabled();
      for (const refused of ['0', '601', '-5']) {
        fireEvent.change(seconds, { target: { value: refused } });
        expect(control('Set')).toBeDisabled();
      }

      fireEvent.change(seconds, { target: { value: '90' } });
      fireEvent.click(control('Set'));
      await pass(0);

      expect(act.mock.lastCall![0].action).toEqual({
        type: 'SET_TIMER',
        remainingMs: 90_000,
      });
    });

    it("sends time's up a quarter of a second after its countdown ends", async () => {
      act.mockResolvedValue(noNews);
      timing({ timer: running, timerShown: true });

      await pass(40_000);
      expect(shownTime()).toBe('0:00');
      expect(control('Pause')).toBeDisabled();
      await pass(249);
      expect(act).not.toHaveBeenCalled();
      await pass(1);
      expect(act).toHaveBeenCalledExactlyOnceWith(timeUp);
    });

    it("sends no time's up for a timer paused or run out", async () => {
      timing({ timer: { ...timer, remainingMs: 5_000 }, timerShown: true });
      await pass(60_000);
      cleanup();
      timing({ timer: { ...timer, remainingMs: 0 }, timerShown: true });
      await pass(60_000);

      expect(shownTime()).toBe("Time's up");
      expect(control('Start')).toBeDisabled();
      expect(control('Reset')).toBeEnabled();
      expect(act).not.toHaveBeenCalled();
    });

    it("sends time's up again if it didn't get through, without a fuss", async () => {
      act.mockRejectedValueOnce(new Error('Failed to fetch'));
      act.mockRejectedValueOnce(new Error('Failed to fetch'));
      const ranOut = { ...timer, remainingMs: 0 };
      act.mockResolvedValue(saved({ timer: ranOut, timerShown: true }, 1));
      timing({ timer: running, timerShown: true });

      await pass(40_250);
      expect(act).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await pass(1_000);
      expect(act).toHaveBeenCalledTimes(2);
      await pass(1_999);
      expect(act).toHaveBeenCalledTimes(2);
      await pass(1);

      expect(act).toHaveBeenCalledTimes(3);
      expect(act).toHaveBeenLastCalledWith(timeUp);
      expect(shownTime()).toBe("Time's up");
    });

    /** Keeps the next action being saved until it's told to finish. */
    function savingSlowly() {
      let finish: () => Promise<void>;
      act.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = async () => {
            resolve(noNews);
            await pass(0);
          };
        }),
      );
      return () => finish();
    }
    const right = () => screen.getAllByRole('button', { name: /^Right/ })[0]!;

    it("holds time's up until the host's own action is saved", async () => {
      const finish = savingSlowly();
      act.mockResolvedValue(noNews);
      timing({ timer: running, timerShown: true, play: { cluesRevealed: 1 } });
      await pass(40_000);
      fireEvent.click(right());
      await pass(5_000);
      expect(act).toHaveBeenCalledTimes(1);

      await finish();
      await pass(100);

      expect(act).toHaveBeenCalledTimes(2);
      expect(act).toHaveBeenLastCalledWith(timeUp);
    });

    it("takes what the host presses while time's up is being saved, after it", async () => {
      const finish = savingSlowly();
      act.mockResolvedValue(noNews);
      timing({ timer: running, timerShown: true, play: { cluesRevealed: 1 } });
      await pass(40_250);
      expect(act).toHaveBeenCalledExactlyOnceWith(timeUp);

      expect(right()).toBeEnabled();
      fireEvent.click(right());
      await pass(0);
      // Once is enough: it's on its way
      expect(right()).toBeDisabled();
      expect(act).toHaveBeenCalledTimes(1);
      await finish();

      expect(act).toHaveBeenCalledTimes(2);
      expect(act.mock.lastCall![0].action).toEqual({
        type: 'JUDGE_ANSWER',
        teamId: 't-owls',
        correct: true,
      });
    });
  });

  describe('a Sequence', () => {
    beforeEach(() => {
      playing = sequences;
      showing({});
    });

    it("shows its 3 clues, then its 4th item and rule as one answer, and the explanation as the host's own", async () => {
      showing({ play: { cluesRevealed: 2 } });
      await renderPresenter();

      expect(clues().map((clue) => clue.textContent)).toEqual([
        expect.stringMatching(/Mercury.*Revealed/),
        expect.stringMatching(/Venus.*Revealed/),
        expect.stringMatching(/Earth.*Hidden/),
      ]);
      const answer = screen.getByRole('region', { name: 'Answer' });
      expect(answer).toHaveTextContent(
        /Mars.*Planets in order from the Sun.*Hidden/,
      );
      expect(
        screen.getByRole('region', { name: 'Explanation' }),
      ).toHaveTextContent('Accept the Red Planet');
      expect(
        screen.queryByRole('region', { name: 'Connection' }),
      ).not.toBeInTheDocument();
    });

    it('offers each clue in turn, then the answer, then moves on', async () => {
      const steps: [Shown, string][] = [
        [{}, 'Reveal clue 1'],
        [{ play: { cluesRevealed: 2 } }, 'Reveal clue 3'],
        [{ play: { cluesRevealed: 3 } }, 'Reveal answer'],
        [{ play: { cluesRevealed: 3, answerRevealed: true } }, 'Finish'],
      ];
      for (const [state, label] of steps) {
        showing(state);
        await renderPresenter();
        expect(main(label)).toBeEnabled();
        cleanup();
      }
    });

    it('shows or hides the answer from the answer itself', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();

      await user.click(
        screen.getByRole('button', {
          name: 'Answer: Mars, Planets in order from the Sun',
          pressed: false,
        }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'REVEAL_ANSWER' },
      });
      cleanup();

      showing({ play: { answerRevealed: true } });
      const again = await renderPresenter();
      await again.click(
        screen.getByRole('button', {
          name: 'Answer: Mars, Planets in order from the Sun',
          pressed: true,
        }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'HIDE_ANSWER' },
      });
    });

    it('judges a right answer for 5, 3 or 2 points by the clues showing', async () => {
      const right = () =>
        within(
          within(screen.getByRole('region', { name: 'Scores' })).getByRole(
            'group',
            { name: 'Owls' },
          ),
        ).getByRole('button', { name: /Right/ });
      for (const [cluesRevealed, points] of [
        [1, '+5'],
        [2, '+3'],
        [3, '+2'],
      ] as const) {
        showing({ play: { cluesRevealed } });
        await renderPresenter();
        expect(right()).toHaveTextContent(points);
        expect(right()).toBeEnabled();
        cleanup();
      }
    });
  });
  describe('a Missing Vowels category', () => {
    beforeEach(() => {
      playing = missingVowels;
      showing({});
    });

    const phrases = () =>
      within(screen.getByRole('list', { name: 'Phrases' })).getAllByRole(
        'listitem',
      );
    const judging = (name: string) =>
      within(screen.getByRole('region', { name: 'Scores' })).getByRole(
        'group',
        { name },
      );

    it("shows its category, every puzzle with its phrase, and the explanation as the host's own", async () => {
      showing({ play: { puzzlesShown: 2 } });
      await renderPresenter();

      expect(
        screen.getByRole('heading', { name: 'Planets' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Puzzle 2 of 3')).toBeInTheDocument();
      expect(phrases().map((phrase) => phrase.textContent)).toEqual([
        expect.stringMatching(/MRC RY.*Mercury.*Played/),
        expect.stringMatching(/VN S.*Venus.*Hidden/),
        expect.stringMatching(/JP TR.*Jupiter.*To come/),
      ]);
      expect(
        screen.getByRole('region', { name: 'Explanation' }),
      ).toHaveTextContent('Only the ones with Roman gods');
    });

    it('says the timer is hidden until it starts, as showing puzzle 1 starts it', async () => {
      await renderPresenter();

      expect(screen.getByRole('region', { name: 'Timer' })).toHaveTextContent(
        'Hidden until it starts',
      );
    });

    const timerControl = (name: string) =>
      within(screen.getByRole('region', { name: 'Timer' })).queryByRole(
        'button',
        { name },
      );
    const twoMinutes = { durationMs: 120_000, remainingMs: 120_000 };

    it('has no Start: Pause is disabled until showing puzzle 1 starts the clock', async () => {
      await renderPresenter();

      expect(timerControl('Start')).not.toBeInTheDocument();
      expect(timerControl('Pause')).toBeDisabled();
      expect(timerControl('Reset')).toBeInTheDocument();
      expect(timerControl('Set')).toBeInTheDocument();
    });

    it('pauses the running clock, and resumes it from what it had left', async () => {
      act.mockResolvedValue(noNews);
      showing({
        play: { puzzlesShown: 1 },
        timer: { ...twoMinutes, startedAt: Date.now() },
        timerShown: true,
      });
      const user = await renderPresenter();
      await user.click(timerControl('Pause')!);
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'PAUSE_TIMER' },
      });
      cleanup();

      showing({
        play: { puzzlesShown: 1 },
        timer: { ...twoMinutes, remainingMs: 90_000, startedAt: null },
        timerShown: true,
      });
      const again = await renderPresenter();
      expect(timerControl('Start')).not.toBeInTheDocument();
      await again.click(timerControl('Resume')!);
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'START_TIMER' },
      });
    });

    it('offers Resume, not Start, once reset after it started', async () => {
      showing({
        play: { puzzlesShown: 1 },
        timer: { ...twoMinutes, startedAt: null },
        timerShown: true,
      });
      await renderPresenter();

      expect(timerControl('Start')).not.toBeInTheDocument();
      expect(timerControl('Resume')).toBeEnabled();
    });

    it('offers Resume on coming back to a category under way, with its clock fresh', async () => {
      showing({ play: { puzzlesShown: 3 }, timerShown: false });
      await renderPresenter();

      expect(timerControl('Start')).not.toBeInTheDocument();
      expect(timerControl('Resume')).toBeEnabled();
    });

    it('says no puzzle is out as the category opens', async () => {
      await renderPresenter();

      expect(screen.getByText('No puzzle out yet')).toBeInTheDocument();
      expect(phrases()[0]).toHaveTextContent(/MRC RY.*Mercury.*To come/);
    });

    it('shows a puzzle, reveals its phrase, then the next, then moves on', async () => {
      const steps: [Shown, string][] = [
        [{}, 'Show puzzle 1'],
        [{ play: { puzzlesShown: 1 } }, 'Reveal phrase'],
        [{ play: { puzzlesShown: 1, phraseRevealed: true } }, 'Next puzzle'],
        [{ play: { puzzlesShown: 3, phraseRevealed: true } }, 'Finish'],
      ];
      for (const [state, label] of steps) {
        showing(state);
        await renderPresenter();
        expect(main(label)).toBeEnabled();
        cleanup();
      }
    });

    it("shows or hides the current puzzle's phrase from the phrase itself", async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { puzzlesShown: 2 } });
      const user = await renderPresenter();

      await user.click(
        screen.getByRole('button', { name: 'Phrase 2: Venus', pressed: false }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'REVEAL_PHRASE' },
      });
      // Only the current one's can be pressed
      expect(
        screen.queryByRole('button', { name: /Phrase 1/ }),
      ).not.toBeInTheDocument();
      cleanup();

      showing({ play: { puzzlesShown: 2, phraseRevealed: true } });
      const again = await renderPresenter();
      await again.click(
        screen.getByRole('button', { name: 'Phrase 2: Venus', pressed: true }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'HIDE_PHRASE' },
      });
    });

    it('judges a team right for +1, and wrong for nothing with penalties off', async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { puzzlesShown: 1 } });
      const user = await renderPresenter();

      expect(
        within(judging('Owls')).getByRole('button', { name: /Right/ }),
      ).toHaveTextContent('Right +1');
      await user.click(
        within(judging('Larks')).getByRole('button', { name: 'Wrong' }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'JUDGE_ANSWER', teamId: 't-larks', correct: false },
      });
    });

    it('says a wrong answer takes a point away with penalties on', async () => {
      settings = { ...CUSTOM_DEFAULT_SETTINGS, missingVowelsPenalties: true };
      showing({
        play: {
          puzzlesShown: 1,
          verdicts: [{ teamId: 't-owls', correct: false, points: -1 }],
        },
      });
      await renderPresenter();

      expect(judging('Owls')).toHaveTextContent(/Wrong this puzzle, −1/);
      expect(
        within(judging('Larks')).getByRole('button', { name: /Wrong/ }),
      ).toHaveTextContent('Wrong −1');
    });

    it("can't judge before a puzzle is out", async () => {
      await renderPresenter();

      expect(
        within(judging('Owls')).getByRole('button', { name: /Right/ }),
      ).toBeDisabled();
    });
  });

  describe('a Connecting Wall', () => {
    beforeEach(() => {
      playing = wall;
      settings = { ...CUSTOM_DEFAULT_SETTINGS, competition: 'COMPETITIVE' };
      showing({});
    });

    const judging = (name: string) =>
      within(screen.getByRole('region', { name: 'Scores' })).getByRole(
        'group',
        { name },
      );
    const tile = (name: string) =>
      within(screen.getByRole('group', { name: 'Tiles to group' })).getByRole(
        'button',
        { name },
      );
    const timerControl = (name: string) =>
      within(screen.getByRole('region', { name: 'Timer' })).queryByRole(
        'button',
        { name },
      );
    const solved = {
      teamId: 't-larks',
      shown: true,
      found: [3, 1, 0, 2],
    };

    it('asks who plays it, offering the first team from the main button', async () => {
      act.mockResolvedValue(noNews);
      const user = await renderPresenter();

      expect(main('Owls play the wall')).toBeEnabled();
      await user.click(
        screen.getByRole('button', { name: 'Larks', pressed: false }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'CHOOSE_WALL_TEAM', teamId: 't-larks' },
      });
    });

    it('shows the wall from the main button once its team is chosen, with no Start', async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { teamId: 't-larks' } });
      const user = await renderPresenter();

      expect(
        screen.getByRole('button', { name: 'Larks', pressed: true }),
      ).toBeInTheDocument();
      expect(tile('Trent')).toBeDisabled();
      expect(timerControl('Start')).not.toBeInTheDocument();
      expect(timerControl('Pause')).toBeDisabled();
      await user.click(main('Show the wall'));
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'SHOW_WALL' },
      });
    });

    it('selects and deselects tiles by their places on the wall', async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { teamId: 't-larks', shown: true, selected: [5] } });
      const user = await renderPresenter();

      expect(
        screen.queryByRole('group', { name: 'Who plays the wall' }),
      ).not.toBeInTheDocument();
      await user.click(tile('Lump'));
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'SELECT_TILE', tile: 2 },
      });
      // Place 5 is group 1's 2nd clue
      expect(tile('Stephen')).toHaveAttribute('aria-pressed', 'true');
      await user.click(tile('Stephen'));
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'DESELECT_TILE', tile: 5 },
      });
    });

    it('lays out each group found in a row, labelled by the order found, with the mistakes and lives', async () => {
      showing({
        play: {
          teamId: 't-larks',
          shown: true,
          found: [2, 0],
          failedAttempts: 2,
          lives: 3,
        },
      });
      await renderPresenter();

      expect(screen.getByRole('group', { name: 'Group 1' })).toHaveTextContent(
        /Lump.*Cheap.*Melon.*Mile/,
      );
      expect(screen.getByRole('group', { name: 'Group 2' })).toHaveTextContent(
        /Trent.*Severn.*Thames.*Tyne/,
      );
      expect(
        within(
          screen.getByRole('group', { name: 'Tiles to group' }),
        ).getAllByRole('button'),
      ).toHaveLength(8);
      expect(
        screen.getByText('2 failed attempts · 3 lives left'),
      ).toBeInTheDocument();
      // Connections are named only once every group is laid out
      expect(
        screen.queryByRole('button', { name: /Correct/ }),
      ).not.toBeInTheDocument();
    });

    it('waits while the tiles are played, showing the solution early only from the wall itself, once asked', async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { teamId: 't-larks', shown: true, found: [1] } });
      const user = await renderPresenter();

      expect(main('Tiles in play')).toBeDisabled();
      const wall = screen.getByRole('region', { name: 'Wall' });
      const showNow = within(wall).getByRole('button', {
        name: 'Show solution now',
      });
      await user.click(showNow);
      const asking = screen.getByRole('dialog', {
        name: 'Show the solution?',
      });
      expect(asking).toHaveTextContent(
        /ends play on the wall for Larks.*lays out the rest.*for nothing/,
      );
      // Cancel first, so the dialog opens with the focus on it
      expect(
        within(asking)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Cancel', 'Show solution']);
      await user.click(within(asking).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(act).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: { type: 'SHOW_SOLUTION' } }),
      );

      await user.click(showNow);
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Show solution',
        }),
      );
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'SHOW_SOLUTION' },
      });
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
    });

    it("offers Show solution once time's up, saying so", async () => {
      act.mockResolvedValue(noNews);
      showing({
        play: { teamId: 't-larks', shown: true, found: [1], frozen: 'TIME_UP' },
      });
      const user = await renderPresenter();

      expect(screen.getByText(/Time's up/)).toBeInTheDocument();
      expect(tile('Trent')).toBeDisabled();
      await user.click(main('Show solution'));
      // Play on the tiles has stopped already, so nothing asks first
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'SHOW_SOLUTION' },
      });
    });

    const row = (name: string) => screen.getByRole('group', { name });
    const inRow = (name: string, button: string | RegExp) =>
      within(row(name)).queryByRole('button', { name: button });

    it("lays each group's connection and explanation out in its own row, with no list apart", async () => {
      showing({
        play: {
          ...solved,
          verdicts: [{ group: 3, teamId: 't-larks', correct: true, points: 1 }],
          connectionsRevealed: 1,
        },
      });
      await renderPresenter();

      expect(row('Group 1')).toHaveTextContent(
        /Brie.*Cheeses.*Revealed.*Explaining Cheeses.*Named right, \+1/,
      );
      expect(row('Group 2')).toHaveTextContent(
        /Stephen.*Kings.*Hidden.*Explaining Kings/,
      );
      expect(
        screen.queryByRole('list', { name: 'Connections' }),
      ).not.toBeInTheDocument();
      expect(main('Connections to judge')).toBeDisabled();
    });

    it("judges the playing team's connection in its row, in turn, which reveals it too", async () => {
      act.mockResolvedValue(noNews);
      showing({
        play: {
          ...solved,
          verdicts: [{ group: 3, teamId: 't-larks', correct: true, points: 1 }],
          connectionsRevealed: 1,
        },
      });
      const user = await renderPresenter();

      expect(inRow('Group 1', /Correct/)).not.toBeInTheDocument();
      expect(inRow('Group 3', 'Correct +1')).toBeDisabled();
      await user.click(inRow('Group 2', 'Correct +1')!);
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: {
          type: 'JUDGE_CONNECTION',
          teamId: 't-larks',
          group: 1,
          correct: true,
        },
      });
      await user.click(inRow('Group 2', 'Incorrect')!);
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: {
          type: 'JUDGE_CONNECTION',
          teamId: 't-larks',
          group: 1,
          correct: false,
        },
      });
      // Nor a reveal apart from judging, nor judging in the Scores
      expect(inRow('Group 2', /Show to the room/)).not.toBeInTheDocument();
      expect(
        within(judging('Larks')).queryByRole('button', { name: /Right/ }),
      ).not.toBeInTheDocument();
    });

    it('names the bonus on the judgement that would complete it', async () => {
      const right = (group: number) => ({
        group,
        teamId: 't-larks',
        correct: true,
        points: 1,
      });
      showing({
        play: {
          ...solved,
          verdicts: [right(3), right(1), right(0)],
          connectionsRevealed: 3,
        },
      });
      await renderPresenter();

      expect(inRow('Group 4', 'Correct +3')).toBeEnabled();
    });

    it('judges a connection undone again without revealing it twice', async () => {
      act.mockResolvedValue(noNews);
      showing({ play: { ...solved, connectionsRevealed: 1 } });
      const user = await renderPresenter();

      expect(row('Group 1')).toHaveTextContent(/Revealed/);
      await user.click(inRow('Group 1', 'Incorrect')!);
      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: {
          type: 'JUDGE_CONNECTION',
          teamId: 't-larks',
          group: 3,
          correct: false,
        },
      });
    });
  });
});
