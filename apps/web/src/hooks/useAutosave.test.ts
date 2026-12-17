import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutosave } from './useAutosave';

/** A save whose calls the test settles by hand. */
function controlledSave() {
  const calls: {
    value: string;
    resolve: () => void;
    reject: (error: Error) => void;
  }[] = [];
  const save = vi.fn(
    (value: string) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ value, resolve, reject });
      }),
  );
  return { save, calls };
}

// In StrictMode, as the app runs, which runs effects twice in dev
function renderAutosave(
  save: (value: string) => Promise<unknown>,
  options?: Parameters<typeof useAutosave>[2],
) {
  return renderHook(({ value }) => useAutosave(value, save, options), {
    initialProps: { value: 'start' },
    wrapper: StrictMode,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAutosave', () => {
  it('saves nothing until something is edited', () => {
    const { save } = controlledSave();
    const { result } = renderAutosave(save);

    act(() => vi.advanceTimersByTime(5000));

    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('saves the latest edit once, 800 ms after editing stops', () => {
    const { save, calls } = controlledSave();
    const { rerender } = renderAutosave(save);

    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(500));
    rerender({ value: 'ab' });
    act(() => vi.advanceTimersByTime(799));
    expect(save).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));

    expect(calls.map((call) => call.value)).toEqual(['ab']);
  });

  it('says Saving from the edit until it is saved, then Saved', async () => {
    const { save, calls } = controlledSave();
    const { result, rerender } = renderAutosave(save);

    rerender({ value: 'a' });
    expect(result.current.status).toBe('saving');
    act(() => vi.advanceTimersByTime(800));
    expect(result.current.status).toBe('saving');
    await act(async () => calls[0]!.resolve());

    expect(result.current.status).toBe('saved');
  });

  it('stays Failed through retries until a save succeeds', async () => {
    const { save, calls } = controlledSave();
    const { result, rerender } = renderAutosave(save);
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(800));

    await act(async () => calls[0]!.reject(new Error('API stopped')));
    expect(result.current.status).toBe('failed');
    act(() => vi.advanceTimersByTime(3000));
    expect(calls).toHaveLength(2);
    expect(result.current.status).toBe('failed');
    await act(async () => calls[1]!.reject(new Error('Still stopped')));
    act(() => vi.advanceTimersByTime(3000));
    await act(async () => calls[2]!.resolve());

    expect(calls.map((call) => call.value)).toEqual(['a', 'a', 'a']);
    expect(result.current.status).toBe('saved');
  });

  it('saves an edit made during a save once that save is done, never two at once', async () => {
    const { save, calls } = controlledSave();
    const { result, rerender } = renderAutosave(save);
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(800));

    rerender({ value: 'ab' });
    act(() => vi.advanceTimersByTime(800));
    expect(calls).toHaveLength(1);
    await act(async () => calls[0]!.resolve());
    expect(calls.map((call) => call.value)).toEqual(['a', 'ab']);
    await act(async () => calls[1]!.resolve());

    expect(result.current.status).toBe('saved');
  });

  it('retries with the latest edit, not the one that failed', async () => {
    const { save, calls } = controlledSave();
    const { rerender } = renderAutosave(save);
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(800));
    await act(async () => calls[0]!.reject(new Error('API stopped')));

    rerender({ value: 'ab' });
    act(() => vi.advanceTimersByTime(800));

    expect(calls.map((call) => call.value)).toEqual(['a', 'ab']);
  });

  it('saves an edit still waiting out its delay when the page is left', () => {
    const { save, calls } = controlledSave();
    const { rerender, unmount } = renderAutosave(save);

    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(300));
    unmount();

    expect(calls.map((call) => call.value)).toEqual(['a']);
  });

  it('stops retrying once the page is left, so an old edit never lands later', async () => {
    const { save, calls } = controlledSave();
    const { rerender, unmount } = renderAutosave(save);
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(800));

    unmount();
    await act(async () => calls[0]!.reject(new Error('API stopped')));
    act(() => vi.advanceTimersByTime(30_000));

    expect(calls).toHaveLength(1);
  });

  it("doesn't retry an error that can't succeed, and says so", async () => {
    const { save, calls } = controlledSave();
    const { result, rerender } = renderAutosave(save, {
      shouldRetry: (error) => (error as Error).message !== 'Signed out',
    });
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(800));

    await act(async () => calls[0]!.reject(new Error('Signed out')));
    act(() => vi.advanceTimersByTime(30_000));

    expect(calls).toHaveLength(1);
    expect(result.current.status).toBe('refused');
  });

  it('asks before the tab is closed while an edit is unsaved', async () => {
    const { save, calls } = controlledSave();
    const { rerender } = renderAutosave(save);
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(closing()).toBe(false);
    rerender({ value: 'a' });
    expect(closing()).toBe(true);
    act(() => vi.advanceTimersByTime(800));
    await act(async () => calls[0]!.resolve());

    expect(closing()).toBe(false);
  });
});
