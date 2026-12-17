import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { TRPCClientError } from '@trpc/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_DEFAULT_SETTINGS,
  SCREENS_VERSION,
  currentPlay,
  initialState,
  type SessionState,
} from 'game';
import { useHostedSession } from './useHostedSession';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  sessions: {
    act: { useMutation: vi.fn() },
    updates: { useSubscription: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const serverTime = Date.parse('2026-12-16T20:00:00Z');

const text = (value: string) => ({ kind: 'text' as const, text: value });
const snapshot = {
  rounds: [
    {
      type: 'CONNECTIONS' as const,
      questions: [
        {
          id: 'q1',
          codename: 'Competitive Squirrel',
          roundType: 'CONNECTIONS' as const,
          content: {
            clues: [
              text('Mercury'),
              text('Venus'),
              text('Earth'),
              text('Mars'),
            ],
            connection: 'Rocky planets',
            explanation: '',
          },
        },
      ],
    },
  ],
};

const initial = initialState(snapshot, [{ id: 't-owls', name: 'Owls' }]);

/** The session as it's read, after the given number of actions. */
const read = (sequence: number, shown: Partial<SessionState> = {}) => ({
  id: 'session-1',
  audienceIdentifier: 'frosty-toucan',
  gameId: 'game-1',
  gameName: 'Friday night',
  settings: CUSTOM_DEFAULT_SETTINGS,
  snapshot,
  ...after(sequence, shown),
});

/** A saved state, each action so far having revealed a clue. */
const after = (sequence: number, shown: Partial<SessionState> = {}) => ({
  state: {
    ...initial,
    progress: [
      [
        {
          play: { ...currentPlay(initial), cluesRevealed: sequence },
          left: null,
        },
      ],
    ],
    ...shown,
  },
  sequence,
  version: SCREENS_VERSION,
});

/** The actions sent, each settled by hand. */
let sent: {
  key: string;
  action: { type: string };
  reply: (saved: ReturnType<typeof after>) => Promise<void>;
  fail: (error: Error) => Promise<void>;
}[];
const refetch = vi.fn();
let status: 'connecting' | 'pending' | 'error';
/** The last update, as tRPC holds it. */
let heard: object | undefined;

/** An answer that never comes, as when the network drops. */
const noAnswer = new TypeError('Failed to fetch');
const refusedAs = (code: string, message = 'No.') =>
  TRPCClientError.from<never>({
    error: { message, code: -32600, data: { code } },
  } as never);

beforeEach(() => {
  vi.useFakeTimers({ now: serverTime });
  vi.clearAllMocks();
  sent = [];
  status = 'pending';
  heard = undefined;
  // With no `setData`: the newest state is the hook's own, not the cache's
  trpc.useUtils.mockReturnValue({
    sessions: { get: { invalidate: refetch } },
  });
  trpc.sessions.act.useMutation.mockReturnValue({
    mutateAsync: ({ key, action }: { key: string; action: { type: string } }) =>
      new Promise((resolve, reject) => {
        sent.push({
          key,
          action,
          reply: (saved) => act(async () => resolve(saved)),
          fail: (error) => act(async () => reject(error)),
        });
      }),
  });
  trpc.sessions.updates.useSubscription.mockImplementation(() => ({
    status,
    data: heard,
    error: status === 'error' ? refusedAs('UNAUTHORIZED') : null,
    reset: vi.fn(),
  }));
});

afterEach(() => {
  vi.useRealTimers();
});

// In StrictMode, as the app runs, which runs effects twice in dev
const hosting = (session = read(0)) =>
  renderHook((props) => useHostedSession(props), {
    initialProps: session,
    wrapper: StrictMode,
  });

/** An update arriving over the subscription. */
const hear = (update: object) =>
  act(() =>
    trpc.sessions.updates.useSubscription.mock.lastCall![1].onData({
      serverTime,
      version: SCREENS_VERSION,
      ...update,
    }),
  );

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const revealClue = { type: 'REVEAL_CLUE' } as const;

describe('the newest state', () => {
  it('is what was read, until the server says an action is saved', async () => {
    const { result } = hosting(read(1));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });

    await act(async () => void result.current.take(revealClue));
    expect(sent.map(({ action }) => action)).toEqual([revealClue]);
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });
    expect(result.current.saving).toBe(true);

    await sent[0]!.reply(after(2));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 2,
    });
    expect(result.current.saving).toBe(false);
  });

  it('follows changes saved elsewhere, as from another tab', () => {
    const { result } = hosting();

    hear(after(1));

    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });
  });

  it('drops a reply older than an update already heard', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));

    // Another tab's action is saved next, and its update overtakes the reply
    hear(after(2));
    await sent[0]!.reply(after(1));

    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 2,
    });
    expect(result.current.saving).toBe(false);
  });

  it('drops an update older than a reply already heard', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));
    await sent[0]!.reply(after(2));

    hear(after(1));

    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 2,
    });
  });

  it('takes a session read again only if it is newer', () => {
    const { result, rerender } = hosting(read(1));
    hear(after(3));

    rerender(read(2));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 3,
    });

    rerender(read(4));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 4,
    });
    // And that's then what an update has to be newer than
    hear(after(3));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 4,
    });
  });
});

describe("the host's actions", () => {
  it('changes nothing when one is refused, says why, and reads the session again', async () => {
    const { result } = hosting(read(1));

    await act(async () => void result.current.take(revealClue));
    await sent[0]!.fail(
      refusedAs('BAD_REQUEST', 'Every clue is already revealed.'),
    );
    expect(result.current.failure).toBe('Every clue is already revealed.');
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });
    expect(result.current.saving).toBe(false);
    expect(refetch).toHaveBeenCalledWith({ id: 'session-1' });

    // Trying again clears it, until that fails too
    await act(async () => void result.current.take(revealClue));
    expect(result.current.failure).toBeNull();
    await sent[1]!.fail(refusedAs('UNAUTHORIZED', 'Sign in to do that.'));
    expect(result.current.failure).toBe('Sign in to do that.');
  });

  it('takes one at a time, ignoring another while one is being saved', async () => {
    const { result } = hosting();

    await act(async () => {
      void result.current.take(revealClue);
      void result.current.take(revealClue);
    });
    expect(sent).toHaveLength(1);

    await sent[0]!.reply(after(1));
    await act(async () => void result.current.take(revealClue));
    expect(sent).toHaveLength(2);
  });

  const timer = {
    durationMs: 40_000,
    remainingMs: 40_000,
    startedAt: serverTime,
  };
  const ranOut = { ...timer, remainingMs: 0, startedAt: null };
  const timeUp = { type: 'TIME_UP' };
  const award = { type: 'AWARD_POINTS', teamId: 't-owls', points: 1 } as const;

  it("saves time's up before an action taken while it's being saved", async () => {
    const { result } = hosting(read(1, { timer }));
    hear(after(1, { timer }));
    await pass(40_250);
    expect(sent.map(({ action }) => action)).toEqual([timeUp]);
    // The host can still act, having done nothing themselves
    expect(result.current.saving).toBe(false);

    await act(async () => void result.current.take(award));
    expect(result.current.saving).toBe(true);
    expect(sent).toHaveLength(1);

    await sent[0]!.reply(after(2, { timer: ranOut }));
    expect(result.current.state.timer).toEqual(ranOut);
    expect(sent.map(({ action }) => action)).toEqual([timeUp, award]);
    await sent[1]!.reply(after(3, { timer: ranOut }));
    expect(result.current.saving).toBe(false);
  });

  it("still saves the host's action when time's up is refused, without a fuss", async () => {
    const { result } = hosting(read(1, { timer }));
    hear(after(1, { timer }));
    await pass(40_250);
    await act(async () => void result.current.take(award));

    await sent[0]!.fail(refusedAs('BAD_REQUEST', "The time isn't up yet."));

    expect(sent.map(({ action }) => action)).toEqual([timeUp, award]);
    expect(result.current.failure).toBeNull();
  });

  it("sends time's up again with its key when no answer comes, without queuing the host's action behind it", async () => {
    const { result } = hosting(read(1, { timer }));
    hear(after(1, { timer }));
    await pass(40_250);
    await act(async () => void result.current.take(award));

    await sent[0]!.fail(noAnswer);
    expect(result.current).toMatchObject({
      paused: 'RECONNECTING',
      saving: false,
      failure: expect.stringMatching(/nothing changed/),
    });
    await pass(1_000);
    expect(sent.map(({ action }) => action)).toEqual([timeUp, timeUp]);
    expect(sent[1]!.key).toBe(sent[0]!.key);

    await sent[1]!.reply(after(2, { timer: ranOut }));
    await pass(60_000);
    expect(result.current.paused).toBeNull();
    expect(sent).toHaveLength(2);
    // Pressed again, it's taken as ever
    await act(async () => void result.current.take(award));
    expect(sent.map(({ action }) => action)).toEqual([timeUp, timeUp, award]);
    expect(sent[2]!.key).not.toBe(sent[0]!.key);
    expect(result.current.failure).toBeNull();
  });

  it("holds time's up until the host's action is saved", async () => {
    const { result } = hosting(read(1, { timer }));
    hear(after(1, { timer }));
    await pass(40_000);
    await act(async () => void result.current.take(award));

    await pass(5_000);
    expect(sent.map(({ action }) => action)).toEqual([award]);
    await sent[0]!.reply(after(2, { timer }));
    await pass(250);

    expect(sent.map(({ action }) => action)).toEqual([award, timeUp]);
  });
});

describe('an action whose answer never comes', () => {
  it('is sent again with the same key, controls paused, until one does', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));
    expect(result.current.paused).toBeNull();

    for (const wait of [1_000, 2_000, 4_000, 5_000]) {
      await sent.at(-1)!.fail(noAnswer);
      expect(result.current).toMatchObject({
        paused: 'RECONNECTING',
        saving: true,
        failure: null,
      });
      const tries = sent.length;
      await pass(wait - 1);
      expect(sent).toHaveLength(tries);
      await pass(1);
      expect(sent).toHaveLength(tries + 1);
    }
    expect(new Set(sent.map(({ key }) => key)).size).toBe(1);
    expect(sent.map(({ action }) => action)).toEqual(
      sent.map(() => revealClue),
    );

    await sent.at(-1)!.reply(after(1));
    expect(result.current).toMatchObject({
      paused: null,
      saving: false,
      failure: null,
    });
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });
    // The next is another action
    const { key } = sent[0]!;
    await act(async () => void result.current.take(revealClue));
    expect(sent.at(-1)!.key).not.toBe(key);
  });

  it('counts as one when nothing is heard for 10 seconds', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));

    await pass(9_999);
    expect(result.current.paused).toBeNull();
    await pass(1);
    expect(result.current.paused).toBe('RECONNECTING');
    await pass(1_000);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.key).toBe(sent[0]!.key);

    await sent[1]!.reply(after(1));
    expect(result.current.paused).toBeNull();
  });

  it('queues nothing pressed meanwhile', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));
    await sent[0]!.fail(noAnswer);

    await act(async () => void result.current.take({ type: 'HIDE_CLUE' }));
    await pass(1_000);
    await sent[1]!.reply(after(1));
    await pass(60_000);

    expect(sent.map(({ action }) => action)).toEqual([revealClue, revealClue]);
  });

  it('stops being sent once the server refuses it, saying why', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));
    await sent[0]!.fail(noAnswer);
    await pass(1_000);

    await sent[1]!.fail(refusedAs('BAD_REQUEST', 'The session is finished.'));

    expect(result.current).toMatchObject({
      paused: null,
      saving: false,
      failure: 'The session is finished.',
    });
    await pass(60_000);
    expect(sent).toHaveLength(2);
  });

  it('counts as one when the server fails, which may be after saving it, up to 3 times', async () => {
    const { result } = hosting();
    await act(async () => void result.current.take(revealClue));
    const broke = refusedAs('INTERNAL_SERVER_ERROR', 'It broke.');

    for (const wait of [1_000, 2_000, 4_000]) {
      await sent.at(-1)!.fail(broke);
      expect(result.current.paused).toBe('RECONNECTING');
      await pass(wait);
    }
    expect(sent).toHaveLength(4);
    expect(new Set(sent.map(({ key }) => key)).size).toBe(1);

    await sent[3]!.fail(broke);
    expect(result.current).toMatchObject({
      paused: null,
      saving: false,
      failure: 'It broke.',
    });
  });

  it('stops being sent once the page is left', async () => {
    const { result, unmount } = hosting();
    await act(async () => void result.current.take(revealClue));
    await sent[0]!.fail(noAnswer);

    unmount();
    await pass(60_000);

    expect(sent).toHaveLength(1);
  });
});

describe('a dropped subscription', () => {
  it('pauses the controls until it is back, keeping the state', () => {
    const { result, rerender } = hosting(read(1));
    expect(result.current.paused).toBeNull();

    status = 'connecting';
    rerender(read(1));
    expect(result.current.paused).toBe('RECONNECTING');
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });

    status = 'pending';
    heard = { ...after(1), serverTime };
    rerender(read(1));
    expect(result.current.paused).toBeNull();
  });

  it('pauses them for good once the server refuses it', () => {
    status = 'error';
    const { result } = hosting();

    expect(result.current.paused).toBe('REFUSED');
  });

  it("doesn't pause them while first connecting, as the state was just read", () => {
    status = 'connecting';
    const { result } = hosting();

    expect(result.current.paused).toBeNull();
  });
});

describe("a reply of a shape this build doesn't know", () => {
  it('is never read, and pauses the controls until one it knows is heard', async () => {
    const { result } = hosting(read(1));
    await act(async () => void result.current.take(revealClue));

    await sent[0]!.reply({ ...after(2), version: 'another version' });

    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 1,
    });
    expect(result.current.paused).toBe('OUTDATED');

    hear(after(2));
    expect(currentPlay(result.current.state)).toMatchObject({
      cluesRevealed: 2,
    });
    expect(result.current.paused).toBeNull();
  });
});

describe('the audience identifier', () => {
  it('is the newest heard, which a session read late never undoes', () => {
    const { result, rerender } = hosting();
    expect(result.current.audienceIdentifier).toBe('frosty-toucan');

    hear({ audienceIdentifier: 'brave-narwhal' });
    expect(result.current.audienceIdentifier).toBe('brave-narwhal');
    rerender(read(1));

    expect(result.current.audienceIdentifier).toBe('brave-narwhal');
  });

  it('is a newer one read again, as when updates have stopped', () => {
    const { result, rerender } = hosting();
    hear({ ...after(0), audienceIdentifier: 'frosty-toucan' });

    // Made in another tab, which this one's lost connection never heard of
    status = 'error';
    rerender({ ...read(0), audienceIdentifier: 'brave-narwhal' });

    expect(result.current.audienceIdentifier).toBe('brave-narwhal');
  });

  it('can be heard from making a new one, even while disconnected', () => {
    status = 'connecting';
    const { result } = hosting();

    act(() => result.current.hearIdentifier('brave-narwhal'));

    expect(result.current.audienceIdentifier).toBe('brave-narwhal');
  });
});

describe('the connection status', () => {
  it('is connected only while updates can arrive', () => {
    const { result, rerender } = hosting();
    const reported = [];
    for (status of ['connecting', 'pending', 'connecting', 'error'] as const) {
      if (status === 'pending') heard = { ...after(0), serverTime };
      rerender(read(0));
      reported.push(result.current.connectionStatus);
    }

    expect(reported).toEqual([
      'connecting',
      'connected',
      'connecting',
      'closed',
    ]);
  });
});
