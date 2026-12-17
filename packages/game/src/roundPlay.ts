import { type z } from 'zod';
import { connectionsPlay } from './connectionsPlay.js';
import { type PlayAction } from './hostActions.js';
import { missingVowelsPlay } from './missingVowelsPlay.js';
import { type QuestionContent } from './roundContent.js';
import { type SessionRoundType } from './roundTypes.js';
import { type GameSettings } from './settings.js';
import { sequencesPlay } from './sequencesPlay.js';
import type { SnapshotQuestion } from './snapshot.js';
import { wallPlay } from './wallPlay.js';

/** What a team was judged on the current question, and scored for it. */
export type Verdict = { teamId: string; correct: boolean; points: number };

/** A team as play knows it: who the session's teams are, in order. */
export type PlayTeam = { id: string; name: string };

/** What one of a round type's own actions leads to. */
export type PlayTaken<Play> = {
  play: Play;
  judged?: Verdict;
  /**
   * Points that follow from play itself, not a scoring decision, as a wall's
   * group found does: undo never voids them, as it never undoes play
   */
  scored?: { teamId: string; points: number };
  startsTimer?: boolean;
  /** Stops a running timer as the action is taken, as solving a wall does */
  stopsTimer?: boolean;
};

/**
 * How a session plays one round type's questions, given each one's content
 * and its play so far. Pure, as the reducer is: no clocks, randomness or I/O
 * (ADR-0002).
 */
export type RoundPlay<
  Content,
  Play extends object,
  View extends object,
  Layout = undefined,
> = {
  /** What a question's timer counts down from, in ms */
  timerMs: number;
  /**
   * What one timer covers: each visit to a question, or the whole round,
   * carrying on from one question to the next within it and starting afresh
   * only as play arrives at the round from another
   */
  timerSpans: 'QUESTION' | 'ROUND';
  /**
   * How the timer starts: by hand, from the presenter's Start, or by play,
   * as one of its actions says (`startsTimer`). Then Start is refused until
   * play has started it in this visit, or the question's play is under way
   * (`underWay`), as on coming back to it, and only resumes it
   */
  timerStarts: 'BY_HAND' | 'BY_PLAY';
  /**
   * Whether a question's play has begun, so a timer started by play can be
   * resumed by hand on coming back to it, with nothing left to start it
   */
  underWay: (play: Play) => boolean;
  /**
   * What each question is laid out as for its session, beyond its content,
   * drawn once as the session starts, with the randomness passed in, and
   * kept in its Snapshot (`layout`), so every screen, replay and reopening
   * sees the same: a wall's shuffle. With its schema, as a stored Snapshot is
   * checked as it's read. Null for none.
   */
  layout: {
    draw: (random: () => number) => Layout;
    schema: z.ZodType<Layout>;
  } | null;
  /** A question's play as it opens, with nothing revealed */
  start: () => Play;
  /**
   * What an action leads to, refusing (`refuse`) one that can't be taken now
   * or isn't this round type's. `judged` makes it a scoring decision, which
   * the session adds to the team's score and undo can void: no other action
   * may come to depend on it (see `reduce`). The team is in the session.
   * `startsTimer` starts the timer as the action is taken, if it's stopped
   * with time left, as showing something the room plays against does
   */
  take: (
    question: { content: Content; play: Play; layout: Layout },
    action: PlayAction,
    settings: GameSettings,
    teams: readonly PlayTeam[],
  ) => PlayTaken<Play>;
  /**
   * The main button's steps, given the session's teams: it offers the first
   * that can be taken
   */
  steps: (teams: readonly PlayTeam[]) => readonly PlayAction[];
  /**
   * What the audience may see of the question. Built field by field, never
   * by copying and removing, so nothing new reaches it by accident
   */
  view: (
    question: { content: Content; play: Play; layout: Layout },
    teams: readonly PlayTeam[],
  ) => View;
  /**
   * What the timer running out does to a question's play, if anything, as
   * it freezes a wall
   */
  timeUp?: (play: Play) => Play;
  /**
   * What's left of one of its scoring decisions once undo voids it: what it
   * showed the room, as judging a wall's connection reveals it, which undo
   * never takes back. Without it, a voided decision changes nothing
   */
  voided?: (
    question: { content: Content; play: Play; layout: Layout },
    action: PlayAction,
  ) => Play;
  /**
   * Whether the room is playing the question itself, as a wall's tiles are,
   * so the main button waits, offering no step that would end it
   */
  waits?: (play: Play) => boolean;
};

/**
 * Each round type a session can play (`SESSION_ROUND_TYPES`), which the
 * reducer and the Public View go through, so neither names a round type, as
 * `ROUND_CONTENT` is for writing one.
 */
export const ROUND_PLAY = {
  CONNECTIONS: connectionsPlay,
  SEQUENCES: sequencesPlay,
  WALL: wallPlay,
  MISSING_VOWELS: missingVowelsPlay,
} as const satisfies Record<SessionRoundType, unknown>;

type LayoutOf<T extends SessionRoundType> = ReturnType<
  NonNullable<(typeof ROUND_PLAY)[T]['layout']>['draw']
>;

/**
 * What a question of a round type is laid out as for its session, in its
 * Snapshot: a wall's shuffle, and nothing for most.
 */
export type QuestionLayout<T extends SessionRoundType> =
  LayoutOf<T> extends undefined ? object : { layout: LayoutOf<T> };

/** How far a question has got, by its round type. */
export type PlayState<T extends SessionRoundType = SessionRoundType> = {
  [Type in T]: { roundType: Type } & ReturnType<
    (typeof ROUND_PLAY)[Type]['start']
  >;
}[T];

/** A question's part of the Public View, by its round type. */
export type QuestionView<T extends SessionRoundType = SessionRoundType> = {
  [Type in T]: { roundType: Type } & ReturnType<
    (typeof ROUND_PLAY)[Type]['view']
  >;
}[T];

/** A question with its play so far, narrowed together by its round type. */
export type QuestionInPlay<T extends SessionRoundType = SessionRoundType> = {
  [Type in T]: SnapshotQuestion<Type> & { play: PlayState<Type> };
}[T];

function playOf(roundType: SessionRoundType) {
  // Each entry's functions take its own content, play and layout, so one
  // taking any of them stands for whichever entry this is
  return ROUND_PLAY[roundType] as unknown as RoundPlay<
    QuestionContent<SessionRoundType>,
    object,
    object,
    unknown
  >;
}

/**
 * What a question of a round type is laid out as for its session, drawn
 * with the randomness given, or undefined for a type with no layout.
 */
export function drawLayout(
  roundType: SessionRoundType,
  random: () => number,
): unknown {
  return playOf(roundType).layout?.draw(random);
}

/** The schema a round type's layout is stored with, or null for none. */
export function layoutSchema(
  roundType: SessionRoundType,
): z.ZodType<unknown> | null {
  return playOf(roundType).layout?.schema ?? null;
}

/** A question's play as it opens, for its round type. */
export function startPlay(roundType: SessionRoundType): PlayState {
  return { ...playOf(roundType).start(), roundType } as PlayState;
}

/** What a question's timer counts down from, in ms, for its round type. */
export function playTimerMs(roundType: SessionRoundType): number {
  return playOf(roundType).timerMs;
}

/** What one timer covers in a round of this type. */
export function playTimerSpans(
  roundType: SessionRoundType,
): RoundPlay<unknown, object, object>['timerSpans'] {
  return playOf(roundType).timerSpans;
}

/** How a timer starts in a round of this type. */
export function playTimerStarts(
  roundType: SessionRoundType,
): RoundPlay<unknown, object, object>['timerStarts'] {
  return playOf(roundType).timerStarts;
}

/** Whether a question's play has begun. */
export function isUnderWay(question: QuestionInPlay): boolean {
  return playOf(question.roundType).underWay(question.play);
}

/** The steps of a question's play that the main button offers, in order. */
export function playSteps(
  roundType: SessionRoundType,
  teams: readonly PlayTeam[],
): readonly PlayAction[] {
  return playOf(roundType).steps(teams);
}

/** Whether the main button waits while the room plays the question. */
export function playWaits(play: PlayState): boolean {
  return playOf(play.roundType).waits?.(play) ?? false;
}

/** A question's play as the timer running out leaves it. */
export function playAtTimeUp(play: PlayState): PlayState {
  const { roundType } = play;
  const timeUp = playOf(roundType).timeUp;
  return timeUp ? ({ ...timeUp(play), roundType } as PlayState) : play;
}

/** A question's play once undo voids one of its scoring decisions. */
export function playAfterVoided(
  question: QuestionInPlay,
  action: PlayAction,
): PlayState {
  const { roundType } = question;
  const voided = playOf(roundType).voided;
  if (!voided) return question.play;
  return { ...voided(asTaken(question), action), roundType } as PlayState;
}

/** The parts of a question in play its round type's functions take. */
function asTaken(question: QuestionInPlay) {
  return {
    content: question.content,
    play: question.play,
    layout: 'layout' in question ? question.layout : undefined,
  };
}

/** What one of a round type's own actions leads to, or InvalidActionError. */
export function takeInPlay(
  question: QuestionInPlay,
  action: PlayAction,
  settings: GameSettings,
  teams: readonly PlayTeam[],
): PlayTaken<PlayState> {
  const { roundType } = question;
  const taken = playOf(roundType).take(
    asTaken(question),
    action,
    settings,
    teams,
  );
  return { ...taken, play: { ...taken.play, roundType } as PlayState };
}

/** What the audience may see of a question, built by its round type. */
export function questionView(
  question: QuestionInPlay,
  teams: readonly PlayTeam[],
): QuestionView {
  const { roundType } = question;
  const view = playOf(roundType).view(asTaken(question), teams);
  return { ...view, roundType } as QuestionView;
}
