import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import path from 'path';

// Set on Vercel for Production alone, so only its builds upload source maps.
// Without it the build is as it always was, with no source maps.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;

const envDir = path.resolve(import.meta.dirname, '../..');
const { WEB_PORT } = loadEnv('development', envDir, 'WEB_PORT');

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    !!sentryAuthToken &&
      sentryVitePlugin({
        org: 'beau-davenport',
        project: 'only-connect-web',
        authToken: sentryAuthToken,
        // Uploaded, then deleted, so the site never serves one
        sourcemaps: {
          filesToDeleteAfterUpload: path.resolve(
            import.meta.dirname,
            'dist/**/*.map',
          ),
        },
        release: {
          name: process.env.VERCEL_GIT_COMMIT_SHA,
          // Linking commits needs git history and Sentry's GitHub app
          setCommits: false,
        },
        telemetry: false,
        // An upload that fails leaves frames unreadable, which is no reason
        // to stop the deploy
        errorHandler: (error) => console.warn(error),
      }),
  ],
  // Hidden: written for the upload, but never named in the scripts
  build: { sourcemap: sentryAuthToken ? 'hidden' : false },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  // VITE_* variables come from the repo root's .env, beside the API's
  envDir,
  // Vercel's commit too, from its build's environment, as the release. A
  // prefix, but no other variable starts with it, and unlike a `define` a
  // test can stub it
  envPrefix: ['VITE_', 'VERCEL_GIT_COMMIT_SHA'],
  // 5174, not Study Hall's 5173, so the two can run side by side. A
  // worktree's .env moves it with WEB_PORT (docs/agents/parallel-work.md)
  server: { port: Number(WEB_PORT) || 5174, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.ts',
  },
});
