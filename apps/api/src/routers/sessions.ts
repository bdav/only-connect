import { type Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  InvalidActionError,
  applyAction,
  gameSettingsSchema,
  hostActionSchema,
  initialState,
  makeAudienceIdentifier,
  normalizeAudienceIdentifier,
  publicView,
  reduce,
  sessionTeamsSchema,
  takeSnapshot,
  type LoggedAction,
  type SessionState,
  type Snapshot,
} from 'game';
import {
  listenForSessionUpdates,
  publishSessionUpdate,
} from '../sessionUpdates.js';
import { atOneMoment } from './atOneMoment.js';
import { withFreshName } from './freshNames.js';
import { protectedProcedure, publicProcedure, router } from './trpc.js';

/** Another author's session is as good as missing: say nothing about it. */
function notFound(what: 'game' | 'session'): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: `No such ${what}.` });
}

/** An audience link that names no session, or no longer does. */
function noSessionAtLink(): never {
  throw new TRPCError({
    code: 'NOT_FOUND',
    message: 'No session is showing at this link.',
  });
}

/**
 * A session's Action Log, in the order the host took its actions, each with
 * when the server took it.
 */
async function actionLog(
  db: Prisma.TransactionClient,
  sessionId: string,
): Promise<LoggedAction[]> {
  const logged = await db.sessionAction.findMany({
    where: { sessionId },
    orderBy: { sequence: 'asc' },
    select: { type: true, payload: true, createdAt: true },
  });
  return logged.map(({ type, payload, createdAt }) => ({
    action: hostActionSchema.parse({
      type,
      ...(payload as Prisma.JsonObject),
    }),
    at: createdAt.getTime(),
  }));
}

/** The parts of a stored session the reducer needs. */
async function stored(
  db: Prisma.TransactionClient,
  session: {
    id: string;
    settings: Prisma.JsonValue;
    snapshot: Prisma.JsonValue;
    state: Prisma.JsonValue;
  },
) {
  const settings = gameSettingsSchema.parse(session.settings);
  // Written only by `start` and `act`, from the engine's own types
  const snapshot = session.snapshot as unknown as Snapshot;
  let state = session.state as unknown as SessionState;
  // Saved before undo (#9) or the timer (#10), it lacks its scoring decisions
  // or timer, so it's replayed from the log. One from before teams never had
  // either, and its log may hold actions since dropped
  if (!('decisions' in state) || !('timer' in state)) {
    const older = state as Pick<SessionState, 'teams'>;
    state =
      older.teams.length === 0
        ? { ...initialState([]), ...older }
        : reduce(
            snapshot,
            settings,
            older.teams,
            await actionLog(db, session.id),
          );
  }
  return { settings, snapshot, state };
}

/**
 * The signed-in author's own sessions. As with games, nobody, the
 * administrator included, reaches another author's here.
 */
export const sessionsRouter = router({
  /**
   * Starts a session of one of the author's games with the teams the host
   * named, taking a Snapshot of its playable questions. Incomplete ones are
   * left out, until Pre-flight lists them first (milestone 4). The host's
   * choice of competition overrides the game's.
   */
  start: protectedProcedure
    .input(z.object({ gameId: z.string() }).and(sessionTeamsSchema))
    .mutation(async ({ ctx, input }) => {
      const game = await atOneMoment(ctx.prisma, (tx) =>
        tx.game.findFirst({
          where: { id: input.gameId, ownerId: ctx.user.id },
          select: {
            id: true,
            ruleset: true,
            settings: true,
            rounds: {
              orderBy: { position: 'asc' },
              select: {
                type: true,
                entries: {
                  orderBy: { position: 'asc' },
                  select: {
                    question: {
                      select: {
                        id: true,
                        codename: true,
                        roundType: true,
                        content: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      );
      if (!game) notFound('game');

      const snapshot = takeSnapshot(
        game.rounds.map((round) => ({
          type: round.type,
          questions: round.entries.map((entry) => entry.question),
        })),
      );
      if (snapshot.rounds.length === 0) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Nothing in this game is ready to play yet.',
        });
      }

      const settings = {
        ...gameSettingsSchema.parse(game.settings),
        competition: input.competition,
      };
      const session = await withFreshName(() =>
        ctx.prisma.$transaction(async (tx) => {
          // The teams' ids are made with them, so the state follows
          const created = await tx.gameSession.create({
            data: {
              ownerId: ctx.user.id,
              gameId: game.id,
              ruleset: game.ruleset,
              settings,
              snapshot,
              state: {},
              audienceIdentifier: makeAudienceIdentifier(Math.random),
              teams: {
                create: input.teamNames.map((name, position) => ({
                  name,
                  position,
                })),
              },
            },
            select: {
              id: true,
              teams: {
                orderBy: { position: 'asc' },
                select: { id: true, name: true },
              },
            },
          });
          await tx.gameSession.update({
            where: { id: created.id },
            data: { state: initialState(created.teams) },
          });
          return created;
        }),
      );
      return { id: session.id };
    }),

  /**
   * Everything the presenter shows: every question, and where play is. The
   * state carries its sequence, the last action's, here as in `act`'s reply
   * and `updates`, so a screen keeps the newest however late one arrives.
   */
  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const session = await ctx.prisma.gameSession.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: {
          id: true,
          settings: true,
          snapshot: true,
          state: true,
          lastSequence: true,
          audienceIdentifier: true,
          game: { select: { id: true, name: true } },
        },
      });
      if (!session) notFound('session');
      const { settings, snapshot, state } = await stored(ctx.prisma, session);
      return {
        id: session.id,
        audienceIdentifier: session.audienceIdentifier,
        settings,
        gameId: session.game?.id ?? null,
        gameName: session.game?.name ?? null,
        snapshot,
        state,
        sequence: session.lastSequence,
      };
    }),

  /**
   * Takes one host action, if it can be taken now: appends it to the log
   * and saves the state it leads to, together. Returns that state
   * and the action's sequence.
   */
  act: protectedProcedure
    .input(z.object({ id: z.string(), action: hostActionSchema }))
    .mutation(async ({ ctx, input }) => {
      const saved = await ctx.prisma.$transaction(async (tx) => {
        // Counting the action first locks the session until this one is
        // saved, so another sent at once waits, then is checked against the
        // state this one leads to
        const counted = await tx.gameSession.updateMany({
          where: { id: input.id, ownerId: ctx.user.id },
          data: { lastSequence: { increment: 1 } },
        });
        if (counted.count === 0) notFound('session');
        const session = await tx.gameSession.findUniqueOrThrow({
          where: { id: input.id },
          select: {
            id: true,
            settings: true,
            snapshot: true,
            state: true,
            lastSequence: true,
          },
        });
        const { settings, snapshot, state } = await stored(tx, session);

        // Taken once the session is locked, so the log's times are in order.
        // The same time is logged, so a replay counts timers the same
        const at = Date.now();
        let next: SessionState;
        try {
          next =
            input.action.type === 'UNDO'
              ? // What it voids is in the log, not the saved state
                reduce(snapshot, settings, state.teams, [
                  ...(await actionLog(tx, input.id)),
                  { action: input.action, at },
                ])
              : applyAction(snapshot, settings, state, input.action, at);
        } catch (error) {
          if (!(error instanceof InvalidActionError)) throw error;
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }

        const { type, ...payload } = input.action;
        await tx.sessionAction.create({
          data: {
            sessionId: input.id,
            sequence: session.lastSequence,
            type,
            payload,
            createdAt: new Date(at),
          },
        });
        await tx.gameSession.update({
          where: { id: input.id },
          data: { state: next },
        });
        return { state: next, sequence: session.lastSequence };
      });
      // Only once it's saved, so no screen shows what didn't happen
      publishSessionUpdate(input.id, saved);
      return saved;
    }),

  /**
   * Makes the session a new Audience Identifier, which cuts off everyone
   * watching at the old one: their screens get NOT_FOUND.
   */
  newAudienceIdentifier: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.prisma.gameSession.findFirst({
        where: { id: input.id, ownerId: ctx.user.id },
        select: { audienceIdentifier: true },
      });
      if (!session) notFound('session');

      const saved = await withFreshName(() => {
        let identifier: string;
        do identifier = makeAudienceIdentifier(Math.random);
        while (identifier === session.audienceIdentifier);
        return ctx.prisma.gameSession.update({
          where: { id: input.id },
          data: { audienceIdentifier: identifier },
          select: { audienceIdentifier: true },
        });
      });
      publishSessionUpdate(input.id, saved);
      return saved;
    }),

  /**
   * The presenter's: the full state and the Audience Identifier now, then
   * whichever changes, when it does, as from another of the host's tabs.
   * Each state carries its sequence, and each update the server's time as
   * it's sent, which the screen corrects its own clock by, to count the
   * timer down in step (ADR-0001).
   */
  updates: protectedProcedure
    .input(z.object({ id: z.string() }))
    .subscription(async function* ({ ctx, input, signal }) {
      const updates = listenForSessionUpdates(input.id, signal);
      try {
        const session = await ctx.prisma.gameSession.findFirst({
          where: { id: input.id, ownerId: ctx.user.id },
          select: {
            id: true,
            settings: true,
            snapshot: true,
            state: true,
            audienceIdentifier: true,
            lastSequence: true,
          },
        });
        if (!session) notFound('session');
        let sequence = session.lastSequence;
        yield {
          state: (await stored(ctx.prisma, session)).state,
          sequence,
          audienceIdentifier: session.audienceIdentifier,
          serverTime: Date.now(),
        };
        for await (const update of updates) {
          if ('audienceIdentifier' in update) {
            yield {
              audienceIdentifier: update.audienceIdentifier,
              serverTime: Date.now(),
            };
          } else if (update.sequence >= sequence) {
            sequence = update.sequence;
            yield { state: update.state, sequence, serverTime: Date.now() };
          }
        }
      } finally {
        updates.stop();
      }
    }),

  /**
   * The audience's, signed out: the Public View of the session at an
   * Audience Identifier, as typed, now and after every change. Only the
   * Public View and the server's time, for the timer, are ever sent, so
   * nothing hidden reaches the audience's browser (ADR-0001). It changes
   * nothing. It ends with NOT_FOUND once the host makes a new identifier.
   */
  watch: publicProcedure
    .input(z.object({ identifier: z.string().max(200) }))
    .subscription(async function* ({ ctx, input, signal }) {
      const identifier = normalizeAudienceIdentifier(input.identifier);
      const found = await ctx.prisma.gameSession.findUnique({
        where: { audienceIdentifier: identifier },
        select: { id: true },
      });
      if (!found) noSessionAtLink();

      const updates = listenForSessionUpdates(found.id, signal);
      try {
        // Read again once listening, so nothing saved in between is missed
        const session = await ctx.prisma.gameSession.findUnique({
          where: { id: found.id },
          select: {
            id: true,
            settings: true,
            snapshot: true,
            state: true,
            audienceIdentifier: true,
            lastSequence: true,
          },
        });
        if (session?.audienceIdentifier !== identifier) noSessionAtLink();
        const { snapshot, state } = await stored(ctx.prisma, session);
        let sequence = session.lastSequence;
        yield { ...publicView(snapshot, state), serverTime: Date.now() };

        for await (const update of updates) {
          if ('audienceIdentifier' in update) {
            if (update.audienceIdentifier !== identifier) noSessionAtLink();
          } else if (update.sequence >= sequence) {
            sequence = update.sequence;
            yield {
              ...publicView(snapshot, update.state),
              serverTime: Date.now(),
            };
          }
        }
      } finally {
        updates.stop();
      }
    }),
});
