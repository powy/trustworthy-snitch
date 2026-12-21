import { defineConfig, devices } from '@playwright/test';

// The browser journeys run against the built API and the built web
// application (`pnpm build` first), on ports the development services do not
// use. The full check passes free ports. E2E_DATABASE_URL names a database the
// global setup migrates and resets: never a database whose data matters.
const apiPort = process.env.E2E_API_PORT ?? '3901';
const webPort = process.env.E2E_WEB_PORT ?? '5901';
// Playwright starts the web servers before the global setup, so the check is
// here too: without it the API would start on an empty DATABASE_URL.
const databaseUrl = process.env.E2E_DATABASE_URL;
if (databaseUrl === undefined || databaseUrl === '') {
  throw new Error(
    'E2E_DATABASE_URL is not set: the journeys need a database they may erase',
  );
}
const apiUrl = `http://127.0.0.1:${apiPort}`;
const webUrl = `http://127.0.0.1:${webPort}`;

export default defineConfig({
  testDir: '.',
  // One worker: the VM is small and the journeys share one database.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'list',
  globalSetup: './global-setup.ts',
  use: {
    baseURL: webUrl,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'api',
      // Playwright starts the web servers before the global setup, and the
      // API refuses a database whose migrations were not applied: they are
      // applied here first. The global setup then loads the data.
      command: 'node api/dist/cli/db-migrate.js && node api/dist/main.js',
      cwd: '..',
      url: `${apiUrl}/api/healthz`,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: databaseUrl,
        API_PORT: apiPort,
        LOG_LEVEL: 'warn',
        // AUTH-R7: the origin the browser sends, the web application's own.
        WEB_ORIGIN: webUrl,
        // No test calls a model, whatever the shell exports.
        EXTRACTOR: 'replay',
        // Long enough to see a run in progress, and to leave the page and come back while it runs.
        REPLAY_DELAY_MS: '3000',
      },
    },
    {
      name: 'web',
      command: `pnpm --filter web exec vite preview --host 127.0.0.1 --port ${webPort} --strictPort`,
      cwd: '..',
      url: webUrl,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: apiUrl },
    },
  ],
});
