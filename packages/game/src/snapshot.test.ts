import { describe, expect, it } from 'vitest';
import { takeSnapshot } from './snapshot.js';

const text = (value: string) => ({ kind: 'text' as const, text: value });

const complete = {
  clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
  connection: 'Rocky planets',
  explanation: '',
};

const question = (id: string, content: unknown = complete) => ({
  id,
  codename: `Codename ${id}`,
  roundType: 'CONNECTIONS' as const,
  content,
});

describe("a session's snapshot", () => {
  it('copies every question with its id, in its rounds and order', () => {
    expect(
      takeSnapshot([
        { type: 'CONNECTIONS', questions: [question('q2'), question('q1')] },
        { type: 'CONNECTIONS', questions: [question('q3')] },
      ]),
    ).toEqual({
      rounds: [
        {
          type: 'CONNECTIONS',
          questions: [question('q2'), question('q1')],
        },
        { type: 'CONNECTIONS', questions: [question('q3')] },
      ],
    });
  });

  it('leaves out incomplete questions, and rounds left with none', () => {
    const unfinished = { ...complete, connection: '' };
    expect(
      takeSnapshot([
        {
          type: 'CONNECTIONS',
          questions: [question('q1', unfinished), question('q2')],
        },
        { type: 'CONNECTIONS', questions: [question('q3', unfinished)] },
        { type: 'CONNECTIONS', questions: [] },
      ]),
    ).toEqual({
      rounds: [{ type: 'CONNECTIONS', questions: [question('q2')] }],
    });
  });

  it('is empty when nothing is playable', () => {
    expect(takeSnapshot([])).toEqual({ rounds: [] });
  });
});
