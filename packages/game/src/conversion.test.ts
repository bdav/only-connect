import { describe, expect, it } from 'vitest';
import { convertQuestion, convertsTo } from './conversion.js';
import { emptyMissingVowelsContent } from './missingVowels.js';
import { emptyWallContent } from './wall.js';

const clue = (text: string) => ({ kind: 'text' as const, text });

const planets = {
  roundType: 'CONNECTIONS' as const,
  content: {
    clues: [clue('Mercury'), clue('Venus'), clue('Earth'), clue('Mars')],
    connection: 'Planets in order from the Sun',
    explanation: 'The rocky ones',
  },
};

describe('converting a question', () => {
  it('turns Connections into a Sequence by place: its 4th clue the 4th item, its connection the rule', () => {
    expect(convertQuestion(planets)).toEqual({
      roundType: 'SEQUENCES',
      content: {
        clues: [clue('Mercury'), clue('Venus'), clue('Earth')],
        fourthItem: clue('Mars'),
        rule: 'Planets in order from the Sun',
        explanation: 'The rocky ones',
      },
    });
  });

  it('turns a Sequence into Connections by place: its 4th item the 4th clue, its rule the connection', () => {
    expect(
      convertQuestion({
        roundType: 'SEQUENCES',
        content: {
          clues: [clue('One'), clue('Two'), clue('Three')],
          fourthItem: clue('Four'),
          rule: 'Counting',
          explanation: '',
        },
      }),
    ).toEqual({
      roundType: 'CONNECTIONS',
      content: {
        clues: [clue('One'), clue('Two'), clue('Three'), clue('Four')],
        connection: 'Counting',
        explanation: '',
      },
    });
  });

  it('loses nothing there and back', () => {
    expect(convertQuestion(convertQuestion(planets)!)).toEqual(planets);
  });

  it('keeps a part-written Connections draft in its places, the empty ones empty', () => {
    expect(
      convertQuestion({
        roundType: 'CONNECTIONS',
        content: { clues: [clue('Mercury')], connection: '', explanation: '' },
      }),
    ).toEqual({
      roundType: 'SEQUENCES',
      content: {
        clues: [clue('Mercury'), clue(''), clue('')],
        fourthItem: clue(''),
        rule: '',
        explanation: '',
      },
    });
  });

  it("keeps a part-written Sequence's 4th item in the 4th place", () => {
    expect(
      convertQuestion({
        roundType: 'SEQUENCES',
        content: {
          clues: [clue('One')],
          fourthItem: clue('Four'),
          rule: '',
          explanation: 'Why',
        },
      }),
    ).toEqual({
      roundType: 'CONNECTIONS',
      content: {
        clues: [clue('One'), clue(''), clue(''), clue('Four')],
        connection: '',
        explanation: 'Why',
      },
    });
  });

  it('loses nothing there and back from a part-written draft', () => {
    const draft = {
      roundType: 'SEQUENCES' as const,
      content: {
        clues: [clue('One'), clue('Two')],
        fourthItem: clue('Four'),
        rule: 'Counting',
        explanation: '',
      },
    };
    expect(convertQuestion(convertQuestion(draft)!)).toEqual({
      ...draft,
      content: {
        ...draft.content,
        clues: [clue('One'), clue('Two'), clue('')],
      },
    });
  });

  it("doesn't convert a wall or a Missing Vowels question", () => {
    expect(
      convertQuestion({ roundType: 'WALL', content: emptyWallContent() }),
    ).toBeNull();
    expect(
      convertQuestion({
        roundType: 'MISSING_VOWELS',
        content: emptyMissingVowelsContent(),
      }),
    ).toBeNull();
  });

  it('says which round type each converts to, if any', () => {
    expect(convertsTo('CONNECTIONS')).toBe('SEQUENCES');
    expect(convertsTo('SEQUENCES')).toBe('CONNECTIONS');
    expect(convertsTo('WALL')).toBeNull();
    expect(convertsTo('MISSING_VOWELS')).toBeNull();
  });
});
