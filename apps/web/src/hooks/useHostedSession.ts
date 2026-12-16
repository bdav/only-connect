import { useRef, useState } from 'react';
import { type HostAction, type SessionState } from 'game';
import { refusal } from '@/lib/refusal';
import { type RouterOutputs, trpc } from '@/lib/trpc';
import { useLiveSession } from './useLiveSession';
import { useTimeUp } from './useTimeUp';

/** A state the server has saved, with the last action's sequence. */
type SavedState = { state: SessionState; sequence: number };

/**
 * The presenter's side of a live session: the newest state, the Audience
 * Identifier and the host's actions, starting from the session as `get`
 * read it. A page showing another session needs a fresh one (a `key`).
 *
 * Replies and updates can overtake each other, so a state is kept only if
 * its sequence is newer than the one held. An action counts only once the
 * server confirms it (ADR-0001): nothing is shown before it's saved. While
 * one is `saving`, the presenter takes no other.
 */
export function useHostedSession(session: RouterOutputs['sessions']['get']) {
  const { id } = session;
  const utils = trpc.useUtils();
  const act = trpc.sessions.act.useMutation();
  const [saved, setSaved] = useState<SavedState>(session);
  // The latest heard. One read with the session may be older, so never
  // replaces it
  const [newIdentifier, setNewIdentifier] = useState<string | null>(null);
  // Whether the host's own action is being saved
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Time's up, if it's being saved, else settled
  const timeUp = useRef<Promise<unknown>>(Promise.resolve());

  /** Keeps a state heard only if it's newer, however late it arrives. */
  function keep({ state, sequence }: SavedState) {
    setSaved((held) => (sequence > held.sequence ? { state, sequence } : held));
  }

  // Read again, as after a failure
  if (session.sequence > saved.sequence) keep(session);

  const { clock, connection } = useLiveSession(
    trpc.sessions.updates,
    { id },
    {
      onUpdate: (update) => {
        if ('state' in update) keep(update);
        if ('audienceIdentifier' in update) {
          setNewIdentifier(update.audienceIdentifier);
        }
      },
    },
  );

  async function save(action: HostAction) {
    keep(await act.mutateAsync({ id, action }));
  }

  async function take(action: HostAction) {
    setFailure(null);
    setSaving(true);
    try {
      // After time's up, if it's on its way, so it's saved first. The host
      // isn't stopped from acting by what they didn't do
      await timeUp.current;
      await save(action);
    } catch (error) {
      setFailure(refusal(error));
      void utils.sessions.get.invalidate({ id });
    } finally {
      setSaving(false);
    }
  }

  useTimeUp(saved.state.timer, clock, saving, () => {
    const sent = save({ type: 'TIME_UP' });
    timeUp.current = sent.catch(() => {});
    return sent;
  });

  return {
    state: saved.state,
    audienceIdentifier: newIdentifier ?? session.audienceIdentifier,
    /** Told a new identifier by the reply to making one */
    hearIdentifier: setNewIdentifier,
    clock,
    connection,
    take,
    saving,
    /** Why the host's latest action didn't happen, until the next is tried */
    failure,
  };
}
