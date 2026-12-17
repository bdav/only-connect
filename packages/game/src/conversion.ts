import { type ConnectionsContent } from './connections.js';
import { type TypedContent } from './roundContent.js';
import { type SupportedRoundType } from './roundTypes.js';
import { SEQUENCE_CLUES, type SequencesContent } from './sequences.js';

/** The round types a question can be converted between, each to the other. */
const CONVERSIONS: Partial<Record<SupportedRoundType, SupportedRoundType>> = {
  CONNECTIONS: 'SEQUENCES',
  SEQUENCES: 'CONNECTIONS',
};

/** The round type a question of this type converts to, or null if none. */
export function convertsTo(
  roundType: SupportedRoundType,
): SupportedRoundType | null {
  return CONVERSIONS[roundType] ?? null;
}

const emptyClue = () => ({ kind: 'text' as const, text: '' });

/** A draft's clues in every one of `places`, the missing ones empty. */
function inPlaces<Clue>(clues: Clue[], places: number, empty: () => Clue) {
  return Array.from({ length: places }, (_, at) => clues[at] ?? empty());
}

function toSequence(content: ConnectionsContent): SequencesContent {
  const places = inPlaces(content.clues, SEQUENCE_CLUES + 1, emptyClue);
  return {
    clues: places.slice(0, SEQUENCE_CLUES),
    fourthItem: places[SEQUENCE_CLUES]!,
    rule: content.connection,
    explanation: content.explanation,
  };
}

function toConnections(content: SequencesContent): ConnectionsContent {
  return {
    clues: [
      ...inPlaces(content.clues, SEQUENCE_CLUES, emptyClue),
      content.fourthItem,
    ],
    connection: content.rule,
    explanation: content.explanation,
  };
}

/**
 * A Connections question as a Sequence, or a Sequence as Connections, by
 * place, so nothing is lost there and back: the first three clues stay
 * where they are, Connections' 4th clue is the Sequence's 4th item, the
 * connection is the rule, and the explanation stays. A part-written draft
 * comes back with every place, the missing ones empty. Null for a round
 * type that doesn't convert (`convertsTo`).
 */
export function convertQuestion(question: TypedContent): TypedContent | null {
  switch (question.roundType) {
    case 'CONNECTIONS':
      return { roundType: 'SEQUENCES', content: toSequence(question.content) };
    case 'SEQUENCES':
      return {
        roundType: 'CONNECTIONS',
        content: toConnections(question.content),
      };
    default:
      return null;
  }
}
