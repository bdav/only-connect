import { defineConfig, devices } from '@playwright/test';

// Journeys across two browser contexts, presenter and audience, that unit
// tests can't cover (`plan.md` §13). They play the seed's game, so the
// database needs `pnpm db:seed` first. Locally they use a running
// `pnpm dev`; otherwise they start the API and web app themselves.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
  },
  projects: [
    // Signs the presenter in once, for every journey
    { name: 'setup', testMatch: /\.setup\.ts$/ },
    // Chromium only: the audience's network check reads Server-Sent Events
    // through the Chrome DevTools Protocol
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      command: 'pnpm start',
      url: 'http://127.0.0.1:3002/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm dev:web',
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
