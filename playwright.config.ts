import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

// Journeys across two browser contexts, presenter and audience, that unit
// tests can't cover (`plan.md` §13). They play the seed's game, so the
// database needs `pnpm db:seed` first. Locally they use a running
// `pnpm dev`; otherwise they start the API and web app themselves.
//
// On the ports in .env, so a worktree's journeys run against its own
// servers, never another checkout's (docs/agents/parallel-work.md)
const apiPort = process.env.PORT || '3002';
const webPort = process.env.WEB_PORT || '5174';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${webPort}`,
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
      url: `http://127.0.0.1:${apiPort}/health`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm dev:web',
      url: `http://localhost:${webPort}`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
