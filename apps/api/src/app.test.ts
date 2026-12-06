import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import request from 'supertest';
import { type PrismaClient } from '@prisma/client';
import { createApp } from './app.js';
import { type LogEntry } from './observability.js';
import { createTestPrisma } from './test-helpers.js';

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

/** The app with a logger and error reporter that record what they're given. */
function recordingApp() {
  const logs: LogEntry[] = [];
  const reports: unknown[] = [];
  const app = createApp({
    log: (entry) => logs.push(entry),
    reportError: (error) => reports.push(error),
    prisma,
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

describe('signing in over HTTP', () => {
  /** The `session_token` cookie a response sets, or undefined. */
  function sessionCookieOf(response: request.Response) {
    const cookies = [response.headers['set-cookie'] ?? []].flat();
    return cookies.find((cookie) => cookie.startsWith('session_token='));
  }

  async function makeInvite() {
    const admin = await prisma.user.create({
      data: { email: `inviter${Date.now()}@example.com`, passwordHash: 'x' },
    });
    return prisma.invite.create({
      data: { token: `http-${Date.now()}`, createdById: admin.id },
    });
  }

  it('sets an HttpOnly, SameSite=Lax cookie that signs you in on the next request, until you sign out', async () => {
    const { app, logs } = recordingApp();
    const invite = await makeInvite();

    const registered = await request(app).post('/trpc/auth.register').send({
      inviteToken: invite.token,
      email: 'http.person@example.com',
      password: 'password123',
    });
    const setCookie = sessionCookieOf(registered);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const cookie = setCookie!.split(';')[0]!;

    const afterRefresh = await request(app)
      .get('/trpc/auth.me')
      .set('Cookie', cookie);
    expect(afterRefresh.body.result.data.user).toMatchObject({
      email: 'http.person@example.com',
    });
    expect(logs.at(-1)).toMatchObject({
      route: '/trpc/auth.me',
      userId: afterRefresh.body.result.data.user.id,
    });

    const signedOut = await request(app)
      .post('/trpc/auth.logout')
      .set('Cookie', cookie)
      .type('json');
    expect(sessionCookieOf(signedOut)).toMatch(/^session_token=;/);

    const afterSignOut = await request(app)
      .get('/trpc/auth.me')
      .set('Cookie', cookie);
    expect(afterSignOut.body.result.data.user).toBeNull();
  });

  it('sets the cookie on logging in too', async () => {
    const { app } = recordingApp();
    const invite = await makeInvite();
    await request(app).post('/trpc/auth.register').send({
      inviteToken: invite.token,
      email: 'http.login@example.com',
      password: 'password123',
    });

    const loggedIn = await request(app)
      .post('/trpc/auth.login')
      .send({ email: 'http.login@example.com', password: 'password123' });

    expect(loggedIn.status).toBe(200);
    expect(sessionCookieOf(loggedIn)).toMatch(/^session_token=[0-9a-f]{64};/);
  });

  it('signs nobody in with an expired login session', async () => {
    const { app } = recordingApp();
    const user = await prisma.user.create({
      data: { email: 'expired@example.com', passwordHash: 'x' },
    });
    await prisma.authSession.create({
      data: {
        token: 'expired-token',
        userId: user.id,
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const response = await request(app)
      .get('/trpc/auth.me')
      .set('Cookie', 'session_token=expired-token');

    expect(response.body.result.data.user).toBeNull();
  });
});
