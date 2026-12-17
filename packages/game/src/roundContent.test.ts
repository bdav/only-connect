import { describe, expect, it } from 'vitest';
import { emptyConnectionsContent } from './connections.js';
import { emptyMissingVowelsContent } from './missingVowels.js';
import { emptySequencesContent } from './sequences.js';
import { questionTitle } from './roundContent.js';
import { emptyWallContent } from './wall.js';

const withConnection = (connection: string) => ({
  ...emptyConnectionsContent(),
  connection,
});

const withRule = (rule: string) => ({ ...emptySequencesContent(), rule });

const withCategory = (category: string) => ({
  ...emptyMissingVowelsContent(),
  category,
});

const withConnections = (...connections: string[]) => ({
  groups: emptyWallContent().groups.map((group, index) => ({
    ...group,
    connection: connections[index] ?? '',
  })),
});

describe("a question's title", () => {
  it("is a Connections question's connection", () => {
    expect(questionTitle('CONNECTIONS', withConnection('Rocky planets'))).toBe(
      'Rocky planets',
    );
  });

  it('leaves out the spaces around it', () => {
    expect(
      questionTitle('CONNECTIONS', withConnection('  Rocky planets\n')),
    ).toBe('Rocky planets');
  });

  it('is nothing while the connection is blank', () => {
    expect(questionTitle('CONNECTIONS', withConnection(' '))).toBeNull();
  });

  it("is a Sequence's rule, without the spaces around it", () => {
    expect(
      questionTitle('SEQUENCES', withRule(' Planets in order from the Sun ')),
    ).toBe('Planets in order from the Sun');
  });

  it('is nothing while the rule is blank, whatever the 4th item', () => {
    expect(
      questionTitle('SEQUENCES', {
        ...withRule(' '),
        fourthItem: { kind: 'text', text: 'Mars' },
      }),
    ).toBeNull();
  });

  it("is a Missing Vowels question's category, without the spaces around it", () => {
    expect(questionTitle('MISSING_VOWELS', withCategory(' Board games '))).toBe(
      'Board games',
    );
  });

  it('is nothing while the category is blank', () => {
    expect(questionTitle('MISSING_VOWELS', withCategory('  '))).toBeNull();
  });

  it("is a wall's connections joined, without the spaces around them", () => {
    expect(
      questionTitle(
        'WALL',
        withConnections('Rivers', ' Kings ', 'Anagrams', 'Cheeses'),
      ),
    ).toBe('Rivers · Kings · Anagrams · Cheeses');
  });

  it('is the connections a partly written wall has so far', () => {
    expect(
      questionTitle('WALL', withConnections('', 'Kings', ' ', 'Cheeses')),
    ).toBe('Kings · Cheeses');
  });

  it('is nothing while a wall has no connections', () => {
    expect(questionTitle('WALL', withConnections(' '))).toBeNull();
  });
});
