import { type Difficulty, type RoundType } from 'game';

// Round names belong to the theme module (plan §12), which milestone 9
// builds; until then they're here
export const ROUND_TYPE_LABELS: Record<RoundType, string> = {
  CONNECTIONS: 'Connections',
  SEQUENCES: 'Sequences',
  WALL: 'Connecting Wall',
  MISSING_VOWELS: 'Missing Vowels',
};

/** A question of each round type, as a sentence names it: "Now a Sequence". */
export const QUESTION_OF_TYPE: Record<RoundType, string> = {
  CONNECTIONS: 'Connections',
  SEQUENCES: 'a Sequence',
  WALL: 'a Connecting Wall',
  MISSING_VOWELS: 'Missing Vowels',
};

/** What a question with no title yet is missing, by round type. */
export const MISSING_TITLE_LABELS: Record<RoundType, string> = {
  CONNECTIONS: 'No connection yet',
  SEQUENCES: 'No rule yet',
  WALL: 'No connections yet',
  MISSING_VOWELS: 'No category yet',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};
