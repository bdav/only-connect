import { type ConnectionsContent } from './connections.js';
import { type QuestionContent, type TypedContent } from './roundContent.js';
import { type SupportedRoundType } from './roundTypes.js';
import { SEQUENCE_CLUES, type SequencesContent } from './sequences.js';

const emptyClue = () => ({ kind: 'text' as const, text: '' });

/** A draft's clues in every one of `places`, the missing ones empty. */
function inPlaces<Clue>(clues: Clue[], places: number, empty: () => Clue) {
  return Array.from({ length: places }, (_, at) => clues[at] ?? empty());
}

/** What one round type's question converts to, and how. */
type Conversion<From, To extends SupportedRoundType> = {
  to: To;
  convert: (content: From) => QuestionContent<To>;
};

/**
 * The round types a question can be converted between, each to the other,
 * by place, so nothing is lost there and back.
 */
const CONVERSIONS: {
  CONNECTIONS: Conversion<ConnectionsContent, 'SEQUENCES'>;
  SEQUENCES: Conversion<SequencesContent, 'CONNECTIONS'>;
} = {
  CONNECTIONS: {
    to: 'SEQUENCES',
    convert: (content) => {
      const places = inPlaces(content.clues, SEQUENCE_CLUES + 1, emptyClue);
      return {
        clues: places.slice(0, SEQUENCE_CLUES),
        fourthItem: places[SEQUENCE_CLUES]!,
        rule: content.connection,
        explanation: content.explanation,
      };
    },
  },
  SEQUENCES: {
    to: 'CONNECTIONS',
    convert: (content) => ({
      clues: [
        ...inPlaces(content.clues, SEQUENCE_CLUES, emptyClue),
        content.fourthItem,
      ],
      connection: content.rule,
      explanation: content.explanation,
    }),
  },
};

function conversionOf(roundType: SupportedRoundType) {
  // Each entry's `convert` takes its own type's content, so one taking any
  // stands for whichever entry this is
  return (CONVERSIONS as Partial<Record<SupportedRoundType, unknown>>)[
    roundType
  ] as Conversion<QuestionContent, SupportedRoundType> | undefined;
}

/** The round type a question of this type converts to, or null if none. */
export function convertsTo(
  roundType: SupportedRoundType,
): SupportedRoundType | null {
  return conversionOf(roundType)?.to ?? null;
}

/**
 * A Connections question as a Sequence, or a Sequence as Connections, by
 * place, so nothing is lost there and back: the first three clues stay
 * where they are, Connections' 4th clue is the Sequence's 4th item, the
 * connection is the rule, and the explanation stays. A part-written draft
 * comes back with every place, the missing ones empty. Null for a round
 * type that doesn't convert (`convertsTo`).
 */
export function convertQuestion({
  roundType,
  content,
}: TypedContent): TypedContent | null {
  const conversion = conversionOf(roundType);
  if (!conversion) return null;
  return {
    roundType: conversion.to,
    content: conversion.convert(content),
  } as TypedContent;
}
