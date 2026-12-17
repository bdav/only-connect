import { describe, expect, it } from 'vitest';
import { gameReadiness, type QuestionStatus } from './games.js';

const ready = (codename: string): QuestionStatus => ({
  codename,
  roundType: 'CONNECTIONS',
  playable: true,
});
const draft = (codename: string) => ({ ...ready(codename), playable: false });
const sequence = (codename: string): QuestionStatus => ({
  ...ready(codename),
  roundType: 'SEQUENCES',
});
/** Rounds of Connections questions. */
const connections = (...rounds: QuestionStatus[][]) =>
  rounds.map((questions) => ({ type: 'CONNECTIONS' as const, questions }));

describe("a game's readiness", () => {
  it('is Ready when every question in every round is playable', () => {
    expect(
      gameReadiness(
        connections(
          [ready('Frosty Toucan'), ready('Brave Otter')],
          [ready('Calm Yak')],
        ),
      ),
    ).toEqual({ ready: true, empty: false, incomplete: [], outOfPlace: [] });
  });

  it('names the incomplete questions by codename, in the order they come', () => {
    expect(
      gameReadiness(
        connections(
          [ready('Frosty Toucan'), draft('Brave Otter')],
          [draft('Calm Yak')],
        ),
      ),
    ).toEqual({
      ready: false,
      empty: false,
      incomplete: ['Brave Otter', 'Calm Yak'],
      outOfPlace: [],
    });
  });

  it('names a question used twice only once', () => {
    expect(
      gameReadiness(connections([draft('Brave Otter')], [draft('Brave Otter')]))
        .incomplete,
    ).toEqual(['Brave Otter']);
  });

  it('is not Ready with no questions to play, even with empty rounds', () => {
    expect(gameReadiness([])).toEqual({
      ready: false,
      empty: true,
      incomplete: [],
      outOfPlace: [],
    });
    expect(gameReadiness(connections([], []))).toEqual({
      ready: false,
      empty: true,
      incomplete: [],
      outOfPlace: [],
    });
  });

  it("isn't Ready with a question in a round of another type, which it names with its type", () => {
    expect(
      gameReadiness([
        ...connections([ready('Frosty Toucan'), sequence('Brave Otter')]),
        { type: 'SEQUENCES', questions: [sequence('Calm Yak')] },
      ]),
    ).toEqual({
      ready: false,
      empty: false,
      incomplete: [],
      outOfPlace: [{ codename: 'Brave Otter', roundType: 'SEQUENCES' }],
    });
  });

  it('names a question out of place in two rounds only once', () => {
    expect(
      gameReadiness(
        connections([sequence('Brave Otter')], [sequence('Brave Otter')]),
      ).outOfPlace,
    ).toEqual([{ codename: 'Brave Otter', roundType: 'SEQUENCES' }]);
  });

  it('names a draft out of place as both', () => {
    const outOfPlaceDraft = { ...sequence('Brave Otter'), playable: false };
    expect(gameReadiness(connections([outOfPlaceDraft]))).toMatchObject({
      incomplete: ['Brave Otter'],
      outOfPlace: [{ codename: 'Brave Otter', roundType: 'SEQUENCES' }],
    });
  });
});
