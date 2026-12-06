import { type Difficulty, type RoundType } from 'game';

// Round names belong to the theme module (plan §12), which milestone 9
// builds; until then they're here
export const ROUND_TYPE_LABELS: Record<RoundType, string> = {
  CONNECTIONS: 'Connections',
  SEQUENCES: 'Sequences',
  WALL: 'Connecting Wall',
  MISSING_VOWELS: 'Missing Vowels',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};
