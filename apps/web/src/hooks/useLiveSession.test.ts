import { StrictMode, useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { TRPCClientError } from '@trpc/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS_VERSION } from 'game';
import { useLiveSession } from './useLiveSession';

type Update = { shown: string; serverTime: number; version: string };
type Result = {
  status: 'idle' | 'connecting' | 'pending' | 'error';
  data: Update | undefined;
  error: TRPCClientError<never> | null;
};

const reset = vi.fn();
let become: (result: Partial<Result>) => void;
let receive: (shown: string, version?: string) => void;

/** A subscription as tRPC gives it, which each test moves on by hand. */
const feed = {
  useSubscription: function useSubscription(
    _: { id: string },
    { onData }: { onData: (update: Update) => void },
  ) {
    const [result, setResult] = useState<Result>({
      status: 'connecting',
      data: undefined,
      error: null,
    });
    become = (change) => act(() => setResult((was) => ({ ...was, ...change })));
    receive = (shown, version = SCREENS_VERSION) => {
      const data = { shown, version, serverTime: Date.now() };
      act(() => {
        onData(data);
        setResult({ status: 'pending', data, error: null });
      });
    };
    return {
      ...result,
      // As tRPC does, it starts again with nothing
      reset: () => {
        reset();
        setResult({ status: 'connecting', data: undefined, error: null });
      },
    };
  },
};

/** The server refusing it, with a code. */
const refusedAs = (code: string) =>
  TRPCClientError.from<never>({
    error: { message: 'No.', code: -32004, data: { code } },
  } as never);
/** The browser giving up on it, as at a proxy's 502 while the API restarts. */
const dropped = new TRPCClientError<never>('Unknown error');

const onUpdate = vi.fn();
const following = () =>
  renderHook(() => useLiveSession(feed, { id: 'session-1' }, { onUpdate }), {
    wrapper: StrictMode,
  });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-16T20:00:00Z') });
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a subscription the server refuses', () => {
  it('is closed, and never tried again', async () => {
    for (const code of ['NOT_FOUND', 'UNAUTHORIZED']) {
      const { result, unmount } = following();
      become({ status: 'error', error: refusedAs(code) });

      expect(result.current.connectionStatus).toBe('closed');
      expect(result.current.reconnecting).toBe(false);
      await pass(60_000);
      expect(reset).not.toHaveBeenCalled();
      unmount();
    }
  });
});

describe('a dropped connection', () => {
  it('is not back until it has heard how the session is now', () => {
    const { result } = following();
    receive('one clue');
    become({ status: 'connecting', error: dropped });

    // As tRPC says once the server answers, before it has read the session
    become({ status: 'pending', error: null });
    expect(result.current).toMatchObject({
      connectionStatus: 'connecting',
      reconnecting: true,
    });

    receive('two clues');
    expect(result.current).toMatchObject({
      connectionStatus: 'connected',
      reconnecting: false,
    });
  });

  it('is tried afresh when an attempt goes 15 seconds unanswered', async () => {
    following();
    receive('one clue');
    become({ status: 'error', error: dropped });
    await pass(1_000);
    expect(reset).toHaveBeenCalledOnce();

    for (const attempts of [2, 3]) {
      await pass(14_999);
      expect(reset).toHaveBeenCalledTimes(attempts - 1);
      await pass(1);
      expect(reset).toHaveBeenCalledTimes(attempts);
    }

    receive('two clues');
    await pass(60_000);
    expect(reset).toHaveBeenCalledTimes(3);
  });

  it('is being made again, keeping what was last heard', () => {
    const { result } = following();
    receive('one clue');
    expect(result.current).toMatchObject({
      connectionStatus: 'connected',
      reconnecting: false,
    });

    // As when the browser itself is trying again
    become({ status: 'connecting', error: dropped });

    expect(result.current).toMatchObject({
      connectionStatus: 'connecting',
      reconnecting: true,
      latest: { shown: 'one clue' },
    });
    receive('two clues');
    expect(result.current).toMatchObject({
      connectionStatus: 'connected',
      reconnecting: false,
      latest: { shown: 'two clues' },
    });
  });

  it('is tried again when the browser gives up, less and less often, until it is back', async () => {
    const { result } = following();
    receive('one clue');

    for (const wait of [1_000, 2_000, 4_000, 5_000, 5_000]) {
      become({ status: 'error', error: dropped });
      expect(result.current).toMatchObject({
        connectionStatus: 'connecting',
        reconnecting: true,
        latest: { shown: 'one clue' },
      });
      reset.mockClear();
      await pass(wait - 1);
      expect(reset).not.toHaveBeenCalled();
      await pass(1);
      expect(reset).toHaveBeenCalledOnce();
      expect(result.current).toMatchObject({
        reconnecting: true,
        latest: { shown: 'one clue' },
      });
    }

    receive('two clues');
    expect(result.current.reconnecting).toBe(false);
    // Dropped again later, it starts over
    become({ status: 'error', error: dropped });
    reset.mockClear();
    await pass(1_000);
    expect(reset).toHaveBeenCalledOnce();
  });

  it('is tried again when the server just ends it', async () => {
    const { result } = following();
    receive('one clue');

    become({ status: 'idle', data: undefined });

    expect(result.current).toMatchObject({
      connectionStatus: 'connecting',
      reconnecting: true,
      latest: { shown: 'one clue' },
    });
    await pass(1_000);
    expect(reset).toHaveBeenCalledOnce();
  });

  it('is not the first attempt, until that goes unanswered', async () => {
    const { result } = following();

    await pass(14_999);
    expect(result.current.reconnecting).toBe(false);
    await pass(1);

    expect(result.current.reconnecting).toBe(true);
    expect(reset).toHaveBeenCalledOnce();
  });

  it('is not the first attempt, until that fails', () => {
    const { result } = following();
    expect(result.current).toMatchObject({
      connectionStatus: 'connecting',
      reconnecting: false,
    });

    become({ error: dropped });

    expect(result.current.reconnecting).toBe(true);
  });
});

describe("an update of a shape this build doesn't know", () => {
  it('is never read, and says the page is outdated until one it knows arrives', () => {
    const { result } = following();
    receive('one clue');
    expect(result.current.outdated).toBe(false);
    onUpdate.mockClear();

    receive('something new', 'another version');
    expect(result.current).toMatchObject({
      outdated: true,
      latest: { shown: 'one clue' },
    });
    expect(onUpdate).not.toHaveBeenCalled();
    // Nothing says otherwise while it's reconnecting
    become({ status: 'connecting', data: undefined, error: dropped });
    expect(result.current.outdated).toBe(true);

    receive('two clues');
    expect(result.current).toMatchObject({
      outdated: false,
      latest: { shown: 'two clues' },
    });
    expect(onUpdate).toHaveBeenCalledOnce();
  });
});
