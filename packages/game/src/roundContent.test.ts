import { describe, expect, it } from 'vitest';
import { emptyConnectionsContent } from './connections.js';
import { emptyMissingVowelsContent } from './missingVowels.js';
import { questionTitle } from './roundContent.js';

const withConnection = (connection: string) => ({
  ...emptyConnectionsContent(),
  connection,
});

const withCategory = (category: string) => ({
  ...emptyMissingVowelsContent(),
  category,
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

  it("is a Missing Vowels question's category, without the spaces around it", () => {
    expect(questionTitle('MISSING_VOWELS', withCategory(' Board games '))).toBe(
      'Board games',
    );
  });

  it('is nothing while the category is blank', () => {
    expect(questionTitle('MISSING_VOWELS', withCategory('  '))).toBeNull();
  });
});
