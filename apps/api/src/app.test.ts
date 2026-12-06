import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('which sites may call the API', () => {
  const web = 'https://connect.example.com';

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** The headers of a browser's preflight from `origin`, asking to call a procedure. */
  async function preflightFrom(origin: string) {
    const { app } = recordingApp();
    const response = await request(app)
      .options('/trpc/healthCheck')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET');
    return response.headers;
  }

  it('lets the web app at CORS_ORIGIN call it, with its cookie', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CORS_ORIGIN', web);

    const headers = await preflightFrom(web);

    expect(headers['access-control-allow-origin']).toBe(web);
    expect(headers['access-control-allow-credentials']).toBe('true');
  });

  // The API names its one origin to every caller, and the browser refuses a
  // site it doesn't name
  it('never names another site as one that may call it', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CORS_ORIGIN', web);

    const headers = await preflightFrom('https://example.com');

    expect(headers['access-control-allow-origin']).not.toBe(
      'https://example.com',
    );
    expect(headers['access-control-allow-origin']).not.toBe('*');
  });

  it('refuses every site in production when CORS_ORIGIN is unset', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CORS_ORIGIN', undefined);

    const headers = await preflightFrom(web);

    expect(headers['access-control-allow-origin']).toBeUndefined();
  });

  it('lets the web app call it from any localhost port in dev', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('CORS_ORIGIN', undefined);

    const headers = await preflightFrom('http://localhost:5174');

    expect(headers['access-control-allow-origin']).toBe(
      'http://localhost:5174',
    );
  });
});
