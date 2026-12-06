import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { type LogEntry } from './observability.js';

/** The app with a logger and error reporter that record what they're given. */
function recordingApp() {
  const logs: LogEntry[] = [];
  const reports: unknown[] = [];
  const app = createApp({
    log: (entry) => logs.push(entry),
    reportError: (error) => reports.push(error),
  });
  return { app, logs, reports };
}

describe('the API over HTTP', () => {
  it('answers /health', async () => {
    const { app } = recordingApp();

    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });

  it('answers the healthCheck procedure with the round types it knows', async () => {
    const { app } = recordingApp();

    const response = await request(app).get('/trpc/healthCheck');

    expect(response.status).toBe(200);
    expect(response.body.result.data).toEqual({
      ok: true,
      roundTypes: ['CONNECTIONS', 'SEQUENCES', 'WALL', 'MISSING_VOWELS'],
    });
  });

  it('logs each request by its path alone', async () => {
    const { app, logs } = recordingApp();

    await request(app).get('/trpc/healthCheck?input=secret');

    expect(logs).toEqual([
      expect.objectContaining({
        level: 'info',
        message: 'request',
        method: 'GET',
        route: '/trpc/healthCheck',
        status: 200,
      }),
    ]);
  });
});
