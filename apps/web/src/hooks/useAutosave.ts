import { useEffect, useRef, useState } from 'react';

/**
 * `failed` is retrying; `refused` failed in a way retrying can't fix, as
 * when the author has been signed out, and waits for the next edit.
 */
export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'refused';

/**
 * Saves `value` through `save` once editing stops for `delayMs`, and says
 * how saving is going. One save at a time: an edit made during a save is
 * saved once that one is done, so the latest edit is always the last saved.
 * A failed save is retried every `retryMs` with the latest edit, and the
 * status stays Failed until one succeeds, unless `shouldRetry` says the
 * error can't succeed. Retrying stops once the page is left, and closing
 * the tab asks first while an edit is unsaved. `flush` saves at once
 * whatever is waiting, a failed save included, and settles once the latest
 * edit is saved, or rejects if it couldn't be.
 */
export function useAutosave<T>(
  value: T,
  save: (value: T) => Promise<unknown>,
  {
    delayMs = 800,
    retryMs = 3000,
    shouldRetry = () => true,
  }: {
    delayMs?: number;
    retryMs?: number;
    shouldRetry?: (error: unknown) => boolean;
  } = {},
): { status: AutosaveStatus; flush: () => Promise<void> } {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const saveRef = useRef(save);
  const latest = useRef(value);
  // Whether there's an edit not yet saved, a save under way, and whether
  // the last save failed
  const unsaved = useRef(false);
  const saving = useRef(false);
  const failed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const left = useRef(false);

  const retryMsRef = useRef(retryMs);
  const shouldRetryRef = useRef(shouldRetry);
  useEffect(() => {
    saveRef.current = save;
    retryMsRef.current = retryMs;
    shouldRetryRef.current = shouldRetry;
  }, [save, retryMs, shouldRetry]);

  // The save under way, and any it goes on to, until all are done
  const underWay = useRef<Promise<void>>(Promise.resolve());

  // Made once, reading only refs, so timers set in any render call the same
  // loop with the latest edit and save function
  const [run] = useState(() => {
    function run(): Promise<void> {
      if (saving.current || !unsaved.current) return underWay.current;
      underWay.current = attempt();
      return underWay.current;
    }
    async function attempt(): Promise<void> {
      saving.current = true;
      unsaved.current = false;
      try {
        await saveRef.current(latest.current);
        failed.current = false;
        setStatus(unsaved.current ? 'saving' : 'saved');
      } catch (error) {
        failed.current = true;
        unsaved.current = true;
        if (left.current) return;
        if (!shouldRetryRef.current(error)) {
          setStatus('refused');
          return;
        }
        setStatus('failed');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void run(), retryMsRef.current);
      } finally {
        saving.current = false;
      }
      if (unsaved.current && !failed.current) await run();
    }
    return run;
  });

  useEffect(() => {
    // The value it started with, or one already seen, as StrictMode runs
    // effects twice, isn't an edit
    if (Object.is(value, latest.current)) return;
    latest.current = value;
    unsaved.current = true;
    if (!failed.current) setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), delayMs);
  }, [value, delayMs, run]);

  // Leaving the page saves an edit still waiting out its delay, once
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      clearTimeout(timer.current);
      if (unsaved.current && !saving.current) {
        void saveRef.current(latest.current).catch(() => {});
      }
    };
  }, []);

  const [flush] = useState(() => async () => {
    clearTimeout(timer.current);
    await run();
    if (unsaved.current) throw new Error("The latest edit isn't saved.");
  });

  // Closing the tab or reloading asks first while an edit is unsaved
  useEffect(() => {
    function warnIfUnsaved(event: BeforeUnloadEvent) {
      if (!unsaved.current && !saving.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnIfUnsaved);
    return () => window.removeEventListener('beforeunload', warnIfUnsaved);
  }, []);

  return { status, flush };
}
