import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env.CI);

/**
 * End-to-end tests against the real API and web app, with the seeded database.
 * Locally they reuse `pnpm dev`; CI starts the production builds.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  // The tests share seeded accounts, so they run one at a time.
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Locally, use the installed Edge so no browser download is needed.
      use: { ...devices['Desktop Chrome'], ...(ci ? {} : { channel: 'msedge' }) },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @tnp/api start',
      url: 'http://localhost:4000/health',
      reuseExistingServer: !ci,
      cwd: '../..',
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @tnp/web start',
      url: 'http://localhost:3000/login',
      reuseExistingServer: !ci,
      cwd: '../..',
      timeout: 120_000,
    },
    // Uploads are checked by the worker. Locally it runs with `pnpm dev`.
    ...(ci
      ? [
          {
            command: 'pnpm --filter @tnp/worker start',
            wait: { stdout: /worker started/ },
            cwd: '../..',
            timeout: 120_000,
          },
        ]
      : []),
  ],
});
