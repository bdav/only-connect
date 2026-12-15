import * as Sentry from '@sentry/react';
import vercel from '../../../../vercel.json';
import { startErrorReports } from './errorReports';

vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  globalHandlersIntegration: vi.fn(),
  linkedErrorsIntegration: vi.fn(),
  dedupeIntegration: vi.fn(),
  httpContextIntegration: vi.fn(),
  reactErrorHandler: vi.fn(() => vi.fn()),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('startErrorReports', () => {
  it('sends nothing without a DSN, leaving React to log errors', () => {
    vi.stubEnv('VITE_SENTRY_DSN', '');

    expect(startErrorReports()).toEqual({});
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('tags every report with the release Vercel built, its commit', () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://key@sentry.example.com/1');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '3c734fd0a1b2');

    startErrorReports();

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ release: '3c734fd0a1b2' }),
    );
  });

  it("sends reports to the site's own origin, without cookies, so blockers let them through", () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://key@sentry.example.com/1');

    startErrorReports();

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        tunnel: '/relay',
        transportOptions: { fetchOptions: { credentials: 'omit' } },
      }),
    );
  });
});

describe("vercel.json's rewrites", () => {
  it("forward the reports' path to only-connect-web's envelope endpoint alone", () => {
    // Vercel takes the first rewrite whose source matches. Sources are
    // path-to-regexp patterns, but these two read the same as RegExps
    const rewrite = vercel.rewrites.find(({ source }) =>
      new RegExp(`^${source}$`).test('/relay'),
    );

    expect(rewrite?.destination).toBe(
      'https://o4512397590265856.ingest.us.sentry.io/api/4512556046286848/envelope/',
    );
  });
});
