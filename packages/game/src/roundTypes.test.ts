import { describe, expect, it } from 'vitest';
import { ROUND_TYPES } from './index.js';

describe('ROUND_TYPES', () => {
  it('lists the four round types in Classic order', () => {
    expect(ROUND_TYPES).toEqual([
      'CONNECTIONS',
      'SEQUENCES',
      'WALL',
      'MISSING_VOWELS',
    ]);
  });
});
