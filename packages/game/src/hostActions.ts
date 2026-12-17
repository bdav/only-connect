import { z } from 'zod';

/** Everything the host can do, checked where it arrives from outside. */
export const hostActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('REVEAL_CLUE') }),
  z.object({ type: z.literal('REVEAL_CONNECTION') }),
  z.object({ type: z.literal('HIDE_CLUE') }),
  z.object({ type: z.literal('HIDE_CONNECTION') }),
  /** A Sequence's 4th item and rule, revealed or hidden together */
  z.object({ type: z.literal('REVEAL_ANSWER') }),
  z.object({ type: z.literal('HIDE_ANSWER') }),
  /**
   * Missing Vowels: shows the next phrase's puzzle, the first as the category
   * opens, leaving the one before for good
   */
  z.object({ type: z.literal('NEXT_PHRASE') }),
  /** The current puzzle's phrase, revealed or hidden again */
  z.object({ type: z.literal('REVEAL_PHRASE') }),
  z.object({ type: z.literal('HIDE_PHRASE') }),
  /**
   * A Connecting Wall: the team that plays it, chosen before it's shown in
   * competitive play
   */
  z.object({
    type: z.literal('CHOOSE_WALL_TEAM'),
    teamId: z.string().max(100),
  }),
  /** Shows the wall's tiles to the room, starting its timer */
  z.object({ type: z.literal('SHOW_WALL') }),
  /**
   * Selects or deselects a tile, by its place on the wall as its session laid
   * it out, from 0: the 4th selected is checked against the groups
   */
  z.object({
    type: z.literal('SELECT_TILE'),
    tile: z.number().int().min(0).max(15),
  }),
  z.object({
    type: z.literal('DESELECT_TILE'),
    tile: z.number().int().min(0).max(15),
  }),
  /** Lays out the groups not found, ending play on the tiles */
  z.object({ type: z.literal('SHOW_SOLUTION') }),
  /**
   * The playing team's connection for a wall's group, by its place in the
   * wall's content, judged right or wrong, which reveals it too
   */
  z.object({
    type: z.literal('JUDGE_CONNECTION'),
    teamId: z.string().max(100),
    group: z.number().int().min(0).max(3),
    correct: z.boolean(),
  }),
  /** Moves to the one after it, into the next round at a round's end */
  z.object({ type: z.literal('NEXT_QUESTION') }),
  /** Moves to any question, by its round and place in it, from 0 */
  z.object({
    type: z.literal('GO_TO_QUESTION'),
    round: z.number().int().min(0),
    question: z.number().int().min(0),
  }),
  /** Moves on as NEXT_QUESTION does, leaving this one marked skipped */
  z.object({ type: z.literal('SKIP_QUESTION') }),
  /** Ends the session, wherever play is: nothing can be done after it */
  z.object({ type: z.literal('FINISH') }),
  /** A team's spoken answer, judged right or wrong by the host */
  z.object({
    type: z.literal('JUDGE_ANSWER'),
    teamId: z.string().max(100),
    correct: z.boolean(),
  }),
  /** Points the host gives a team by hand, whatever has been judged */
  z.object({
    type: z.literal('AWARD_POINTS'),
    teamId: z.string().max(100),
    points: z.number().int().min(1).max(100),
  }),
  /** A score put right by hand: points added, or taken away if negative */
  z.object({
    type: z.literal('CORRECT_SCORE'),
    teamId: z.string().max(100),
    points: z
      .number()
      .int()
      .min(-100)
      .max(100)
      .refine((points) => points !== 0),
  }),
  /**
   * Voids the latest scoring decision not already voided, naming it by the
   * sequence of the action that made it: refused if that's no longer the
   * latest, so one the host never saw is never voided
   */
  z.object({
    type: z.literal('UNDO'),
    decision: z.number().int().min(1),
  }),
  /** Starts the question's timer, or carries on from where it's paused */
  z.object({ type: z.literal('START_TIMER') }),
  z.object({ type: z.literal('PAUSE_TIMER') }),
  /** Stops it at its full time, to be started again */
  z.object({ type: z.literal('RESET_TIMER') }),
  /** Changes what it has left, running or not, but not its full time */
  z.object({
    type: z.literal('SET_TIMER'),
    remainingMs: z.number().int().min(1_000).max(600_000),
  }),
  /** The countdown reached nothing: sent by the presenter, not the host */
  z.object({ type: z.literal('TIME_UP') }),
]);

export type HostAction = z.infer<typeof hostActionSchema>;

/**
 * What the server takes itself, never the host: apart from
 * `hostActionSchema`, so the host can't send one.
 */
export const serverActionSchema = z.discriminatedUnion('type', [
  /**
   * The presenter reopened an unfinished session while its timer ran: it
   * stops at what it had left at the last save before, however long ago
   */
  z.object({ type: z.literal('PAUSE_AFTER_INTERRUPTION') }),
]);

export type ServerAction = z.infer<typeof serverActionSchema>;

/** Any action the Action Log takes: the host's or the server's own. */
export type LoggableAction = HostAction | ServerAction;

/**
 * An undo logged before it named its decision: it voided whichever was the
 * latest.
 */
export type UnnamedUndo = { type: 'UNDO'; decision?: undefined };

/**
 * An action as the Action Log holds it, with its sequence there, from 1, and
 * when the server took it, in milliseconds since the epoch: the only time the
 * reducer ever sees.
 */
export type LoggedAction = {
  action: LoggableAction | UnnamedUndo;
  at: number;
  sequence: number;
};

/**
 * An action whose effect follows from the state alone. Undo's doesn't: it
 * takes the Action Log, so a session's actions go through `takeAction`.
 */
export type StateAction = Exclude<HostAction, { type: 'UNDO' }>;

/**
 * The actions a round type's play takes (`ROUND_PLAY`): each belongs to one
 * or more of them, and the rest refuse it. Every other is the session's own,
 * the same whatever is being played.
 */
export type PlayAction = Extract<
  StateAction,
  {
    type:
      | 'REVEAL_CLUE'
      | 'REVEAL_CONNECTION'
      | 'HIDE_CLUE'
      | 'HIDE_CONNECTION'
      | 'REVEAL_ANSWER'
      | 'HIDE_ANSWER'
      | 'NEXT_PHRASE'
      | 'REVEAL_PHRASE'
      | 'HIDE_PHRASE'
      | 'CHOOSE_WALL_TEAM'
      | 'SHOW_WALL'
      | 'SELECT_TILE'
      | 'DESELECT_TILE'
      | 'SHOW_SOLUTION'
      | 'JUDGE_CONNECTION'
      | 'JUDGE_ANSWER';
  }
>;

/** An action that can't be taken in the state it was sent in. */
export class InvalidActionError extends Error {
  override name = 'InvalidActionError';
}

/** Refuses an action that can't be taken now, saying why. */
export function refuse(message: string): never {
  throw new InvalidActionError(message);
}

/**
 * Refuses an undo, given the sequence of the latest scoring decision still
 * counting, unless that's the one it names. One from before undo named any
 * needs only that there is one.
 */
export function checkNamesLatest(
  latest: number | undefined,
  { decision }: Extract<HostAction, { type: 'UNDO' }> | UnnamedUndo,
) {
  if (latest === undefined) refuse('There is no scoring decision to undo.');
  if (decision !== undefined && decision !== latest) {
    refuse(
      'The latest scoring decision has changed. Check it, then undo again.',
    );
  }
}

/** Refuses anything once the session is finished. */
export function refuseFinished(): never {
  refuse('The session is finished.');
}
