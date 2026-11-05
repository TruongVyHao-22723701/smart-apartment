import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.E2E_BASE_URL || !process.env.E2E_SEED_PASSWORD)
  throw new Error('Use npm run e2e: it creates an isolated database, seed and HTTPS server');

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: process.env.CI === 'true',
  reporter: 'line',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  outputDir: process.env.E2E_OUTPUT_DIR ?? join(tmpdir(), 'sa-e2e-results'),
  use: {
    baseURL: process.env.E2E_BASE_URL,
    // Ephemeral localhost certificate: never changes the browser/OS trust store.
    ignoreHTTPSErrors: true,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Only this run's throwaway localhost key (see e2e/run.mjs); required for service workers.
        launchOptions: {
          args: [`--ignore-certificate-errors-spki-list=${process.env.E2E_CERT_SPKI ?? ''}`],
        },
      },
    },
  ],
});
