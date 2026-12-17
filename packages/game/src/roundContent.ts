import { z } from 'zod';
import {
  connectionsDraftSchema,
  connectionsPlayableSchema,
  emptyConnectionsContent,
  type ConnectionsContent,
} from './connections.js';
import {
  emptyMissingVowelsContent,
  missingVowelsDraftSchema,
  missingVowelsPlayableSchema,
  type MissingVowelsContent,
} from './missingVowels.js';
import {
  emptySequencesContent,
  sequencesDraftSchema,
  sequencesPlayableSchema,
  type SequencesContent,
} from './sequences.js';
import {
  SUPPORTED_ROUND_TYPES,
  type RoundType,
  type SupportedRoundType,
} from './roundTypes.js';
import {
  emptyWallContent,
  wallDraftSchema,
  wallPlayableSchema,
  type WallContent,
} from './wall.js';

/**
 * What the engine knows of one round type's question content: its draft
 * schema, which every save passes; its playable schema, which makes a
 * question Ready; the content a new question starts with; and its title.
 */
type RoundContent<Content> = {
  draftSchema: z.ZodType<Content>;
  playableSchema: z.ZodType<Content>;
  emptyContent: () => Content;
  title: (content: Content) => string | null;
};

/**
 * Each supported round type's content, which creating, saving, titling and
 * editing a question go through, so none of them names a round type. Each
 * of milestone 3's tickets adds its own (plan §6.1).
 */
export const ROUND_CONTENT = {
  CONNECTIONS: {
    draftSchema: connectionsDraftSchema,
    playableSchema: connectionsPlayableSchema,
    emptyContent: emptyConnectionsContent,
    title: (content) => content.connection.trim() || null,
  } satisfies RoundContent<ConnectionsContent>,
  SEQUENCES: {
    draftSchema: sequencesDraftSchema,
    playableSchema: sequencesPlayableSchema,
    emptyContent: emptySequencesContent,
    title: (content) => content.rule.trim() || null,
  } satisfies RoundContent<SequencesContent>,
  WALL: {
    draftSchema: wallDraftSchema,
    playableSchema: wallPlayableSchema,
    emptyContent: emptyWallContent,
    title: ({ groups }) =>
      groups
        .map(({ connection }) => connection.trim())
        .filter(Boolean)
        .join(' · ') || null,
  } satisfies RoundContent<WallContent>,
  MISSING_VOWELS: {
    draftSchema: missingVowelsDraftSchema,
    playableSchema: missingVowelsPlayableSchema,
    emptyContent: emptyMissingVowelsContent,
    title: (content) => content.category.trim() || null,
  } satisfies RoundContent<MissingVowelsContent>,
} as const satisfies Record<SupportedRoundType, unknown>;

/** A question's content as it's being written, by round type. */
export type QuestionContent<T extends SupportedRoundType = SupportedRoundType> =
  ReturnType<(typeof ROUND_CONTENT)[T]['emptyContent']>;

/** A question's round type with its content, which narrows on the type. */
export type TypedContent = {
  [T in SupportedRoundType]: { roundType: T; content: QuestionContent<T> };
}[SupportedRoundType];

/**
 * The content of any supported round type, as a save sends it: typed for
 * the client, and only checked to be an object, as what it must hold
 * depends on its question's round type, which `parseDraft` checks it
 * against once the question is found.
 */
export const questionContentInput = z.custom<QuestionContent>(
  (value) => typeof value === 'object' && value !== null,
  { message: 'Content must be an object.' },
);

function contentOf(roundType: SupportedRoundType) {
  // Each entry's functions take its own content, so one taking any of them
  // stands for whichever entry this is
  return ROUND_CONTENT[roundType] as unknown as RoundContent<QuestionContent>;
}

const isSupported = (roundType: RoundType): roundType is SupportedRoundType =>
  (SUPPORTED_ROUND_TYPES as readonly RoundType[]).includes(roundType);

/**
 * Content checked against its own round type's draft schema, with that
 * type, or null when it isn't a draft of that type, or the type can't be
 * written yet.
 */
export function parseDraft(
  roundType: RoundType,
  content: unknown,
): TypedContent | null {
  if (!isSupported(roundType)) return null;
  const parsed = contentOf(roundType).draftSchema.safeParse(content);
  return parsed.success
    ? ({ roundType, content: parsed.data } as TypedContent)
    : null;
}

/** Whether content passes its round type's playable schema. */
export function isPlayable({ roundType, content }: TypedContent): boolean {
  return contentOf(roundType).playableSchema.safeParse(content).success;
}

/** A new question's content, for its round type. */
export function emptyContent(roundType: SupportedRoundType): QuestionContent {
  return contentOf(roundType).emptyContent();
}

/**
 * What a question's author recognises it by, worked out from its content
 * and never typed: a Connections question's connection, a Sequence's rule,
 * the connections a wall has so far, joined, or a Missing Vowels category.
 * Null while there's nothing to work it from. It gives the answer away, so
 * lists hide it.
 */
export function questionTitle<T extends SupportedRoundType>(
  roundType: T,
  content: QuestionContent<T>,
): string | null {
  return contentOf(roundType).title(content);
}
