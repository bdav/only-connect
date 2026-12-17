import { StrictMode } from 'react';
import {
  act as settle,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TRPCClientError } from '@trpc/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_DEFAULT_SETTINGS,
  initialState,
  type PlayState,
  type SessionState,
} from 'game';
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

const teams = [
  { id: 't-owls', name: 'Owls' },
  { id: 't-larks', name: 'Larks' },
];
const start = () => initialState(snapshot, teams);

/** What differs from the start, in the state or the question's own play. */
type Shown = Partial<Omit<SessionState, 'play'>> & {
  play?: Partial<PlayState<'CONNECTIONS'>>;
};

const act = vi.fn();
const newAudienceIdentifier = vi.fn();

/** A saved state by its sequence. What's shown first is on 0. */
const saved = ({ play, ...state }: Shown, sequence: number) => ({
  state: { ...start(), ...state, play: { ...start().play, ...play } },
  sequence,
});
/** A reply no newer than what's shown, for tests only of what's sent. */
const noNews = saved({}, 0);

function showing(state: Shown) {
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
      ...saved(state, 0),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  trpc.useUtils.mockReturnValue({
    sessions: { get: { invalidate: vi.fn() } },
  });
  trpc.sessions.updates.useSubscription.mockReturnValue({
    status: 'pending',
    data: undefined,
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

  it('ends the round with nothing more to do', async () => {
    showing({
      question: 1,
      play: { cluesRevealed: 4, connectionRevealed: true },
    });
    await renderPresenter();

    expect(main('End of the round')).toBeDisabled();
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
    settle(() => onData({ audienceIdentifier: 'brave-narwhal', serverTime }));
    expect(link).toHaveTextContent('brave-narwhal');
    expect(clues()[0]).toHaveTextContent(/Mercury.*Revealed/);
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
          },
        ],
      });
      const user = await renderPresenter({ uncover: false });

      expect(decisions()).toHaveLength(1);
      await user.click(screen.getByRole('button', { name: 'Undo' }));

      expect(act).toHaveBeenLastCalledWith({
        id: 'session-1',
        action: { type: 'UNDO' },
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
      const on = (question: number) => ({ round: 0, question });
      showing({
        question: 1,
        decisions: [
          { type: 'AWARD_POINTS', teamId: 't-owls', points: 9, ...on(0) },
          {
            type: 'JUDGE_ANSWER',
            correct: false,
            teamId: 't-owls',
            points: 0,
            ...on(0),
          },
          {
            type: 'JUDGE_ANSWER',
            correct: true,
            teamId: 't-larks',
            points: 3,
            ...on(0),
          },
          { type: 'AWARD_POINTS', teamId: 't-owls', points: 2, ...on(1) },
          { type: 'CORRECT_SCORE', teamId: 't-larks', points: -1, ...on(1) },
          { type: 'CORRECT_SCORE', teamId: 't-owls', points: 4, ...on(1) },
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
          <MemoryRouter initialEntries={['/sessions/session-1']}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<PresenterPage />} />
            </Routes>
          </MemoryRouter>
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
});
