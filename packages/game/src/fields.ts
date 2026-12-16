import { z } from 'zod';

// Fields the round types' question schemas share

/**
 * A text clue. Connections and Sequences add pictures and audio in
 * milestone 6; a wall's clues stay text only.
 */
export const textClue = z.object({
  kind: z.literal('text'),
  text: z.string().max(500),
});

/** Text that isn't blank, as a playable question needs. */
export const filledIn = z.string().trim().min(1);
