import * as Sentry from '@sentry/react';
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
});
