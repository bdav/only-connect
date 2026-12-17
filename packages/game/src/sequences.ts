import { z } from 'zod';
import { filledIn, textClue } from './fields.js';

/** How many clues a Sequence reveals before its 4th item. */
export const SEQUENCE_CLUES = 3;

/**
 * Any Sequences question as it's being written, which every save passes,
 * so autosave never fails because a question is incomplete. Its parts map
 * onto a Connections question's: the first three clues, the 4th item to the
 * 4th clue, and the rule to the connection.
 */
export const sequencesDraftSchema = z.object({
  /** The clues, in their order */
  clues: z.array(textClue).max(SEQUENCE_CLUES),
  /** What comes next, which the teams name */
  fourthItem: textClue,
  /** What orders them, shown to the audience as a connection is */
  rule: z.string().max(500),
  explanation: z.string().max(2000),
});

export type SequencesContent = z.infer<typeof sequencesDraftSchema>;

/** A question that hasn't been written yet: 3 empty clues and an empty 4th. */
export function emptySequencesContent(): SequencesContent {
  return {
    clues: Array.from({ length: SEQUENCE_CLUES }, () => ({
      kind: 'text',
      text: '',
    })),
    fourthItem: { kind: 'text', text: '' },
    rule: '',
    explanation: '',
  };
}

/**
 * A Sequences question ready to play: 3 clues, a 4th item and a rule, none
 * of them blank. The explanation is optional.
 */
export const sequencesPlayableSchema = sequencesDraftSchema.extend({
  clues: z.array(textClue.extend({ text: filledIn })).length(SEQUENCE_CLUES),
  fourthItem: textClue.extend({ text: filledIn }),
  rule: filledIn,
});
