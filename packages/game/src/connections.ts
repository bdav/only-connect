import { z } from 'zod';

/** A text clue. Pictures and audio join it in milestone 6. */
const textClue = z.object({
  kind: z.literal('text'),
  text: z.string().max(500),
});

/**
 * Any Connections question as it's being written, which every save passes,
 * so autosave never fails because a question is incomplete.
 */
export const connectionsDraftSchema = z.object({
  clues: z.array(textClue).max(4),
  connection: z.string().max(500),
  explanation: z.string().max(2000),
});

export type ConnectionsContent = z.infer<typeof connectionsDraftSchema>;

/** A question that hasn't been written yet: 4 empty clues and nothing else. */
export function emptyConnectionsContent(): ConnectionsContent {
  return {
    clues: Array.from({ length: 4 }, () => ({ kind: 'text', text: '' })),
    connection: '',
    explanation: '',
  };
}

const filledIn = z.string().trim().min(1);

/**
 * A Connections question ready to play: 4 clues and a connection, none of
 * them blank. The explanation is optional. Passing it is what makes a
 * question Ready, with no publishing step.
 */
export const connectionsPlayableSchema = connectionsDraftSchema.extend({
  clues: z.array(textClue.extend({ text: filledIn })).length(4),
  connection: filledIn,
});
