import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  InvalidActionError,
  SCREENS_VERSION,
  gameSettingsSchema,
  hostActionSchema,
  initialState,
  makeAudienceIdentifier,
  normalizeAudienceIdentifier,
  publicView,
  sessionTeamsSchema,
  storeState,
  takeSnapshot,
} from 'game';
import {
  appendAction,
  followSession,
  listSessions,
  readSession,
  saveAudienceIdentifier,
} from '../actionLog.js';
import { atOneMoment } from './atOneMoment.js';
import { withFreshName } from './freshNames.js';
import { protectedProcedure, publicProcedure, router } from './trpc.js';

/** Another author's game is as good as missing: say nothing about it. */
function noSuchGame(): never {
  throw new TRPCError({ code: 'NOT_FOUND', message: 'No such game.' });
}

/** An audience link that names no session, or no longer does. */
function noSessionAtLink(): never {
  throw new TRPCError({
    code: 'NOT_FOUND',
    message: 'No session is showing at this link.',
  });
}

/**
 * What a screen is sent, with the version of its shape, as a page loaded
 * before a deploy can't be sure to read what comes after it.
 */
function toScreen<T extends object>(sent: T) {
  return { ...sent, version: SCREENS_VERSION };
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
      if (!game) noSuchGame();

      const snapshot = takeSnapshot(
        game.rounds.map((round) => ({
          type: round.type,
          questions: round.entries.map((entry) => entry.question),
        })),
        // A wall's shuffle, drawn once here and kept
        Math.random,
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
            data: { state: storeState(initialState(snapshot, created.teams)) },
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
      const { game, ...session } = await readSession(ctx.prisma, {
        id: input.id,
        by: { hostId: ctx.user.id },
      });
      return toScreen({
        ...session,
        gameId: game?.id ?? null,
        gameName: game?.name ?? null,
      });
    }),

  /**
   * One of the author's games' sessions, newest first, as the game page
   * lists them: each one's status, when it was played, and its scores.
   */
  list: protectedProcedure
    .input(z.object({ gameId: z.string() }))
    .query(async ({ ctx, input }) => {
      const game = await ctx.prisma.game.findFirst({
        where: { id: input.gameId, ownerId: ctx.user.id },
        select: { id: true },
      });
      if (!game) noSuchGame();

      const sessions = await listSessions(ctx.prisma, {
        gameId: game.id,
        hostId: ctx.user.id,
      });
      return sessions.map(({ state, ...session }) => ({
        ...session,
        teams: state.teams.map(({ name, score }) => ({ name, score })),
      }));
    }),

  /**
   * Takes one host action, if it can be taken now: appends it to the log
   * and saves the state it leads to, together. Returns that state
   * and the action's sequence. The screen makes the `key`, one for each
   * action, and sends it again with the action if no reply comes: one
   * already saved isn't applied again, and the reply is the newest state.
   */
  act: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        key: z.string().min(1).max(100),
        action: hostActionSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const access = { id: input.id, by: { hostId: ctx.user.id } };
      try {
        return toScreen(
          await appendAction(ctx.prisma, access, input.action, input.key),
        );
      } catch (error) {
        if (!(error instanceof InvalidActionError)) throw error;
        throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
      }
    }),

  /**
   * The presenter opening a session again, as after an interruption: if its
   * timer is running, the server pauses it at what it had left at the last
   * save (`PAUSE_AFTER_INTERRUPTION`), so the host resumes once the room is
   * ready. Otherwise, as once paused already or finished, it changes
   * nothing, so sending it twice is harmless. Says whether it paused.
   */
  reopen: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const access = { id: input.id, by: { hostId: ctx.user.id } };
      try {
        await appendAction(ctx.prisma, access, {
          type: 'PAUSE_AFTER_INTERRUPTION',
        });
        return { paused: true };
      } catch (error) {
        if (!(error instanceof InvalidActionError)) throw error;
        return { paused: false };
      }
    }),

  /**
   * Makes the session a new Audience Identifier, which cuts off everyone
   * watching at the old one: their screens get NOT_FOUND.
   */
  newAudienceIdentifier: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const access = { id: input.id, by: { hostId: ctx.user.id } };
      const { audienceIdentifier: old } = await readSession(ctx.prisma, access);
      return withFreshName(() => {
        let identifier: string;
        do identifier = makeAudienceIdentifier(Math.random);
        while (identifier === old);
        return saveAudienceIdentifier(ctx.prisma, access, identifier);
      });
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
      const access = { id: input.id, by: { hostId: ctx.user.id } };
      for await (const { changed } of followSession(
        ctx.prisma,
        access,
        signal,
      )) {
        yield toScreen({ ...changed, serverTime: Date.now() });
      }
    }),

  /**
   * The audience's, signed out: the Public View of the session at an
   * Audience Identifier, as typed, now and after every change. Only the
   * Public View, the server's time, for the timer, and the version of their
   * shape are ever sent, so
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

      // Already checked by its identifier, as a guest has no id of their own
      const access = { id: found.id, by: 'SERVER' } as const;
      for await (const { session, changed } of followSession(
        ctx.prisma,
        access,
        signal,
      )) {
        // Checked even at first, as it may have changed since it was found
        if (session.audienceIdentifier !== identifier) noSessionAtLink();
        if ('state' in changed) {
          yield toScreen({
            ...publicView(session.snapshot, session.state),
            serverTime: Date.now(),
          });
        }
      }
    }),
});
