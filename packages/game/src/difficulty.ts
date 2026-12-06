/** An author's estimate of how hard a question is, safe to show players. */
export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;

export type Difficulty = (typeof DIFFICULTIES)[number];
