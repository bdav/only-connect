import { describe, expect, it } from 'vitest';
import { emptyConnectionsContent } from './connections.js';
import { questionTitle } from './titles.js';

const withConnection = (connection: string) => ({
  ...emptyConnectionsContent(),
  connection,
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
});
