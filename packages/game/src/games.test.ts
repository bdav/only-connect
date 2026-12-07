import { describe, expect, it } from 'vitest';
import { gameReadiness } from './games.js';

const ready = (codename: string) => ({ codename, playable: true });
const draft = (codename: string) => ({ codename, playable: false });

describe("a game's readiness", () => {
  it('is Ready when every question in every round is playable', () => {
    expect(
      gameReadiness([
        [ready('Frosty Toucan'), ready('Brave Otter')],
        [ready('Calm Yak')],
      ]),
    ).toEqual({ ready: true, empty: false, incomplete: [] });
  });

  it('names the incomplete questions by codename, in the order they come', () => {
    expect(
      gameReadiness([
        [ready('Frosty Toucan'), draft('Brave Otter')],
        [draft('Calm Yak')],
      ]),
    ).toEqual({
      ready: false,
      empty: false,
      incomplete: ['Brave Otter', 'Calm Yak'],
    });
  });

  it('names a question used twice only once', () => {
    expect(
      gameReadiness([[draft('Brave Otter')], [draft('Brave Otter')]])
        .incomplete,
    ).toEqual(['Brave Otter']);
  });

  it('is not Ready with no questions to play, even with empty rounds', () => {
    expect(gameReadiness([])).toEqual({
      ready: false,
      empty: true,
      incomplete: [],
    });
    expect(gameReadiness([[], []])).toEqual({
      ready: false,
      empty: true,
      incomplete: [],
    });
  });
});
