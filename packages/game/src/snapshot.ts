import {
  connectionsPlayableSchema,
  type ConnectionsContent,
} from './connections.js';
import { type RoundType, type SupportedRoundType } from './roundTypes.js';

/** A question as a session took it when it started, with its id. */
export type SnapshotQuestion = {
  id: string;
  codename: string;
  roundType: 'CONNECTIONS';
  content: ConnectionsContent;
};

/**
 * Every question a session plays, in its rounds and order, copied when it
 * started, so later edits never change it (ADR-0003).
 */
export type Snapshot = {
  rounds: { type: SupportedRoundType; questions: SnapshotQuestion[] }[];
};

/** A game's rounds of questions as they are now. */
export type RoundToSnapshot = {
  type: RoundType;
  questions: {
    id: string;
    codename: string;
    roundType: RoundType;
    content: unknown;
  }[];
};

/**
 * Copies a game's playable questions for a session, in their rounds and
 * order. Incomplete questions are left out, and so is a round left with
 * none; Pre-flight lists them before starting (milestone 4).
 */
export function takeSnapshot(rounds: RoundToSnapshot[]): Snapshot {
  return {
    rounds: rounds.flatMap((round) => {
      if (round.type !== 'CONNECTIONS') return [];
      const questions = round.questions.flatMap((question) => {
        const playable = connectionsPlayableSchema.safeParse(question.content);
        if (question.roundType !== 'CONNECTIONS' || !playable.success) {
          return [];
        }
        return [
          {
            id: question.id,
            codename: question.codename,
            roundType: question.roundType,
            content: playable.data,
          },
        ];
      });
      return questions.length > 0 ? [{ type: round.type, questions }] : [];
    }),
  };
}
