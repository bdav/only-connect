import {
  type GameSessionStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { TRPCError } from '@trpc/server';
import {
  gameSettingsSchema,
  readState,
  snapshotSchema,
  storeState,
  takeAction,
  type GameSettings,
  type HostAction,
  type ServerAction,
  type SessionState,
  type Snapshot,
  type StoredSession,
} from 'game';
import {
  listenForSessionUpdates,
  publishSessionUpdate,
  type SequencedState,
} from './sessionUpdates.js';

/**
 * The one way in and out of a session's Action Log (ADR-0002): append an
 * action, read the state the log has led to, list a game's sessions by it,
 * and follow what changes.
 */

/**
 * A session, and who is reaching it: its host, by their own id, as another
 * author's is as good as missing, or the server itself, which reaches any.
 */
export type SessionAccess = { id: string; by: { hostId: string } | 'SERVER' };

/** A session as it is now. */
export type CurrentSession = SequencedState & {
  id: string;
  audienceIdentifier: string;
  settings: GameSettings;
  snapshot: Snapshot;
  /** The game it was started from, unless that's since been deleted */
  game: { id: string; name: string } | null;
};

/**
 * What's new each time something in a followed session changes: everything at
 * first, then the state or the Audience Identifier. The parts that haven't
 * changed are left out, and named here so a caller may look for them.
 */
export type SessionChange =
  | (SequencedState & { audienceIdentifier: string })
  | (SequencedState & { audienceIdentifier?: undefined })
  | { audienceIdentifier: string; state?: undefined; sequence?: undefined };

/** What the engine needs of a stored session, its whole Action Log included. */
const storedSelect = {
  settings: true,
  snapshot: true,
  state: true,
  actions: {
    orderBy: { sequence: 'asc' },
    select: {
      sequence: true,
      type: true,
      payload: true,
      key: true,
      createdAt: true,
    },
  },
} satisfies Prisma.GameSessionSelect;

/** A session read with `storedSelect`, as the engine takes it. */
function asStored(
  session: Prisma.GameSessionGetPayload<{ select: typeof storedSelect }>,
): StoredSession {
  return {
    settings: gameSettingsSchema.parse(session.settings),
    snapshot: snapshotSchema.parse(session.snapshot),
    state: session.state,
    log: session.actions,
  };
}

/** What every read of a session selects. */
const currentSelect = {
  ...storedSelect,
  id: true,
  lastSequence: true,
  audienceIdentifier: true,
  game: { select: { id: true, name: true } },
} satisfies Prisma.GameSessionSelect;

function whereReached({ id, by }: SessionAccess) {
  return by === 'SERVER' ? { id } : { id, ownerId: by.hostId };
}

/** Another author's session is as good as missing: say nothing about it. */
function notFound(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'No such session.' });
}

/** The session as it is now, or NOT_FOUND. */
export async function readSession(
  prisma: PrismaClient,
  access: SessionAccess,
): Promise<CurrentSession> {
  const session = await prisma.gameSession.findFirst({
    where: whereReached(access),
    select: currentSelect,
  });
  if (!session) notFound();
  const stored = asStored(session);
  return {
    id: session.id,
    audienceIdentifier: session.audienceIdentifier,
    settings: stored.settings,
    snapshot: stored.snapshot,
    game: session.game,
    state: readState(stored),
    sequence: session.lastSequence,
  };
}

/** A session as its game lists it. */
export type ListedSession = {
  id: string;
  status: GameSessionStatus;
  startedAt: Date;
  finishedAt: Date | null;
  state: SessionState;
};

/** A game's sessions that this host started, newest first. */
export async function listSessions(
  prisma: PrismaClient,
  { gameId, hostId }: { gameId: string; hostId: string },
): Promise<ListedSession[]> {
  const sessions = await prisma.gameSession.findMany({
    where: { gameId, ownerId: hostId },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    select: {
      ...storedSelect,
      id: true,
      status: true,
      startedAt: true,
      finishedAt: true,
    },
  });
  return sessions.map((session) => ({
    id: session.id,
    status: session.status,
    startedAt: session.startedAt,
    finishedAt: session.finishedAt,
    state: readState(asStored(session)),
  }));
}

/**
 * Takes one action, the host's or the server's own, whatever it is, if it
 * can be taken now: appends it to
 * the log and saves the state it leads to, together, then tells everyone
 * following. Returns that state and the action's sequence. Throws NOT_FOUND,
 * or the engine's InvalidActionError if it can't be taken, saving nothing.
 *
 * The host's screen gives each action a `key` of its own, and sends it again
 * with the same one if it never hears back. One already in the log is never
 * applied again: it just returns the session as it is now. The server's own
 * actions need none.
 */
export async function appendAction(
  prisma: PrismaClient,
  access: SessionAccess,
  action: HostAction | ServerAction,
  key?: string,
): Promise<SequencedState> {
  const { id } = access;
  const { saved, isNew } = await prisma.$transaction(async (tx) => {
    // Written to without changing it, which locks the session until this
    // action is saved, so another sent at once waits, then is checked against
    // the state this one leads to
    const locked = await tx.gameSession.updateMany({
      where: whereReached(access),
      data: { lastSequence: { increment: 0 } },
    });
    if (locked.count === 0) notFound();
    const session = await tx.gameSession.findUniqueOrThrow({
      where: { id },
      select: currentSelect,
    });
    const stored = asStored(session);
    if (key && session.actions.some((logged) => logged.key === key)) {
      const { lastSequence: sequence } = session;
      return { saved: { state: readState(stored), sequence }, isNew: false };
    }
    const sequence = session.lastSequence + 1;

    // Taken once the session is locked, so the log's times are in order.
    // The same time is logged, so a replay counts timers the same
    const at = Date.now();
    const state = takeAction(stored, action, at, sequence);

    const { type, ...payload } = action;
    await tx.sessionAction.create({
      data: {
        sessionId: id,
        sequence,
        type,
        payload,
        key,
        createdAt: new Date(at),
      },
    });
    await tx.gameSession.update({
      where: { id },
      // Nothing is taken once it's finished, so the result is saved just once
      data: {
        lastSequence: sequence,
        state: storeState(state),
        status: state.result ?? 'UNFINISHED',
        finishedAt: state.result && new Date(at),
      },
    });
    return { saved: { state, sequence }, isNew: true };
  });
  // Only once it's saved, so no screen shows what didn't happen
  if (isNew) publishSessionUpdate(id, saved);
  return saved;
}

/**
 * Saves a session's new Audience Identifier, then tells everyone following.
 * It isn't an action, so it's never in the log. Throws NOT_FOUND, or
 * Prisma's unique error if another session has it, telling nobody.
 */
export async function saveAudienceIdentifier(
  prisma: PrismaClient,
  access: SessionAccess,
  audienceIdentifier: string,
): Promise<{ audienceIdentifier: string }> {
  const { count } = await prisma.gameSession.updateMany({
    where: whereReached(access),
    data: { audienceIdentifier },
  });
  if (count === 0) notFound();
  const saved = { audienceIdentifier };
  publishSessionUpdate(access.id, saved);
  return saved;
}

/**
 * The session as it is now, then again after every change to it, each time
 * with what changed. A state older than the last is dropped. It ends once `signal`
 * aborts, and throws NOT_FOUND if there's no such session.
 */
export async function* followSession(
  prisma: PrismaClient,
  access: SessionAccess,
  signal: AbortSignal | undefined,
): AsyncGenerator<{
  session: CurrentSession;
  changed: SessionChange;
}> {
  // Before reading, so nothing saved in between is missed
  const updates = listenForSessionUpdates(access.id, signal);
  try {
    let session = await readSession(prisma, access);
    const { state, sequence, audienceIdentifier } = session;
    yield { session, changed: { state, sequence, audienceIdentifier } };
    for await (const changed of updates) {
      if ('sequence' in changed && changed.sequence < session.sequence) {
        continue;
      }
      session = { ...session, ...changed };
      yield { session, changed };
    }
  } finally {
    updates.stop();
  }
}
