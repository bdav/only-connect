import { describe, expect, it } from 'vitest';
import {
  emptySequencesContent,
  sequencesDraftSchema,
  sequencesPlayableSchema,
} from './sequences.js';

const complete = {
  clues: [
    { kind: 'text', text: 'Mercury' },
    { kind: 'text', text: 'Venus' },
    { kind: 'text', text: 'Earth' },
  ],
  fourthItem: { kind: 'text', text: 'Mars' },
  rule: 'Planets in order from the Sun',
  explanation: '',
};

describe('a Sequences draft', () => {
  it('accepts an empty question, so saving never fails for being incomplete', () => {
    expect(
      sequencesDraftSchema.safeParse(emptySequencesContent()).success,
    ).toBe(true);
  });

  it('starts with 3 empty clues, an empty 4th item and no rule', () => {
    expect(emptySequencesContent()).toEqual({
      clues: [
        { kind: 'text', text: '' },
        { kind: 'text', text: '' },
        { kind: 'text', text: '' },
      ],
      fourthItem: { kind: 'text', text: '' },
      rule: '',
      explanation: '',
    });
  });

  it('refuses more than 3 clues, or a clue or 4th item that is not text', () => {
    const fourClues = {
      ...complete,
      clues: [...complete.clues, { kind: 'text', text: 'Mars' }],
    };
    const pictureClue = {
      ...complete,
      clues: [
        { kind: 'picture', renditionId: 'x' },
        ...complete.clues.slice(1),
      ],
    };
    const pictureFourth = {
      ...complete,
      fourthItem: { kind: 'picture', renditionId: 'x' },
    };

    expect(sequencesDraftSchema.safeParse(fourClues).success).toBe(false);
    expect(sequencesDraftSchema.safeParse(pictureClue).success).toBe(false);
    expect(sequencesDraftSchema.safeParse(pictureFourth).success).toBe(false);
  });

  it('refuses a draft with no 4th item or rule', () => {
    const noFourth = { ...complete, fourthItem: undefined };
    const noRule = { ...complete, rule: undefined };

    expect(sequencesDraftSchema.safeParse(noFourth).success).toBe(false);
    expect(sequencesDraftSchema.safeParse(noRule).success).toBe(false);
  });
});

describe('a playable Sequences question', () => {
  function isPlayable(content: unknown) {
    return sequencesPlayableSchema.safeParse(content).success;
  }

  it('has 3 clues, a 4th item and a rule, with or without an explanation', () => {
    expect(isPlayable(complete)).toBe(true);
    expect(isPlayable({ ...complete, explanation: 'Accept "Mars".' })).toBe(
      true,
    );
  });

  it('is not playable short of a clue', () => {
    expect(isPlayable({ ...complete, clues: complete.clues.slice(0, 2) })).toBe(
      false,
    );
  });

  it('is not playable with a blank clue, 4th item or rule', () => {
    const blankClue = {
      ...complete,
      clues: [...complete.clues.slice(0, 2), { kind: 'text', text: '  ' }],
    };

    expect(isPlayable(blankClue)).toBe(false);
    expect(
      isPlayable({ ...complete, fourthItem: { kind: 'text', text: ' ' } }),
    ).toBe(false);
    expect(isPlayable({ ...complete, rule: '\n' })).toBe(false);
  });
});
