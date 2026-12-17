import { connectionsPlay } from './connectionsPlay.js';
import { type PlayAction } from './hostActions.js';
import { missingVowelsPlay } from './missingVowelsPlay.js';
import { type QuestionContent } from './roundContent.js';
import { type SessionRoundType } from './roundTypes.js';
import { type GameSettings } from './settings.js';
import { sequencesPlay } from './sequencesPlay.js';
import { type SnapshotQuestion } from './snapshot.js';

/** What a team was judged on the current question, and scored for it. */
export type Verdict = { teamId: string; correct: boolean; points: number };

/** What one of a round type's own actions leads to. */
export type PlayTaken<Play> = {
  play: Play;
  judged?: Verdict;
  startsTimer?: boolean;
};

/**
 * How a session plays one round type's questions, given each one's content
 * and its play so far. Pure, as the reducer is: no clocks, randomness or I/O
 * (ADR-0002).
 */
export type RoundPlay<Content, Play extends object, View extends object> = {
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
    question: { content: Content; play: Play },
    action: PlayAction,
    settings: GameSettings,
  ) => PlayTaken<Play>;
  /** The main button's steps: it offers the first that can be taken */
  steps: readonly PlayAction[];
  /**
   * What the audience may see of the question. Built field by field, never
   * by copying and removing, so nothing new reaches it by accident
   */
  view: (question: { content: Content; play: Play }) => View;
};

/**
 * Each round type a session can play (`SESSION_ROUND_TYPES`), which the
 * reducer and the Public View go through, so neither names a round type, as
 * `ROUND_CONTENT` is for writing one. #18 adds the Connecting Wall's.
 */
export const ROUND_PLAY = {
  CONNECTIONS: connectionsPlay,
  SEQUENCES: sequencesPlay,
  MISSING_VOWELS: missingVowelsPlay,
} as const satisfies Record<SessionRoundType, unknown>;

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
  // Each entry's functions take its own content and play, so one taking any
  // of them stands for whichever entry this is
  return ROUND_PLAY[roundType] as unknown as RoundPlay<
    QuestionContent<SessionRoundType>,
    object,
    object
  >;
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
export function playSteps(roundType: SessionRoundType): readonly PlayAction[] {
  return playOf(roundType).steps;
}

/** What one of a round type's own actions leads to, or InvalidActionError. */
export function takeInPlay(
  question: QuestionInPlay,
  action: PlayAction,
  settings: GameSettings,
): PlayTaken<PlayState> {
  const { roundType } = question;
  const taken = playOf(roundType).take(question, action, settings);
  return { ...taken, play: { ...taken.play, roundType } as PlayState };
}

/** What the audience may see of a question, built by its round type. */
export function questionView(question: QuestionInPlay): QuestionView {
  const { roundType } = question;
  return { ...playOf(roundType).view(question), roundType } as QuestionView;
}
