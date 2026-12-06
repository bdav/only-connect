import { describe, expect, it } from 'vitest';
import {
  connectionsDraftSchema,
  connectionsPlayableSchema,
  emptyConnectionsContent,
} from './connections.js';

const complete = {
  clues: [
    { kind: 'text', text: 'Mercury' },
    { kind: 'text', text: 'Venus' },
    { kind: 'text', text: 'Earth' },
    { kind: 'text', text: 'Mars' },
  ],
  connection: 'Rocky planets',
  explanation: '',
};

describe('a Connections draft', () => {
  it('accepts an empty question, so saving never fails for being incomplete', () => {
    expect(
      connectionsDraftSchema.safeParse(emptyConnectionsContent()).success,
    ).toBe(true);
  });

  it('refuses more than 4 clues, or a clue that is not text', () => {
    const fiveClues = {
      ...complete,
      clues: [...complete.clues, { kind: 'text', text: 'Jupiter' }],
    };
    const pictureClue = {
      ...complete,
      clues: [
        { kind: 'picture', renditionId: 'x' },
        ...complete.clues.slice(1),
      ],
    };

    expect(connectionsDraftSchema.safeParse(fiveClues).success).toBe(false);
    expect(connectionsDraftSchema.safeParse(pictureClue).success).toBe(false);
  });
});

describe('a playable Connections question', () => {
  function isPlayable(content: unknown) {
    return connectionsPlayableSchema.safeParse(content).success;
  }

  it('has 4 clues and a connection, with or without an explanation', () => {
    expect(isPlayable(complete)).toBe(true);
    expect(
      isPlayable({ ...complete, explanation: 'All inside the belt' }),
    ).toBe(true);
  });

  it('is not playable short of a clue', () => {
    expect(isPlayable({ ...complete, clues: complete.clues.slice(0, 3) })).toBe(
      false,
    );
  });

  it('is not playable with a blank clue or a blank connection', () => {
    const blankClue = {
      ...complete,
      clues: [...complete.clues.slice(0, 3), { kind: 'text', text: '   ' }],
    };

    expect(isPlayable(blankClue)).toBe(false);
    expect(isPlayable({ ...complete, connection: ' ' })).toBe(false);
  });
});
