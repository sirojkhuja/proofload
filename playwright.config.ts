import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/proofload/';
// CI installs Playwright's own browser. Locally, use the Chrome that is already there.
const channel = process.env.CI ? undefined : 'chrome';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Each test runs several simulations at once, so keep the number of tests in parallel low.
  workers: 3,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'retain-on-failure', channel },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 860 }, channel },
    },
    { name: 'mobile', testMatch: /layout/, use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: {
    command:
      'ACCOUNTS=true BASE_PATH=/proofload/ pnpm build && BASE_PATH=/proofload/ pnpm preview --port 4173 --strictPort',
    url,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
