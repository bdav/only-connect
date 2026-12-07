import { describe, expect, it } from 'vitest';
import { backToFrom } from './backTo';

describe('backToFrom', () => {
  it('reads the back link a game left for the question editor', () => {
    expect(
      backToFrom({ backTo: { path: '/games/g1', label: 'Friday night' } }),
    ).toEqual({ path: '/games/g1', label: 'Friday night' });
  });

  it('ignores state without one, or one leading out of the app', () => {
    for (const state of [
      null,
      'stale',
      {},
      { backTo: { path: '/games/g1' } },
      { backTo: { path: 'https://example.com', label: 'Away' } },
      { backTo: { path: '//example.com', label: 'Away' } },
    ]) {
      expect(backToFrom(state)).toBeNull();
    }
  });
});
