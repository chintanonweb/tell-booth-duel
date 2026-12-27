import { defineConfig, devices } from '@playwright/test';

// Playwright loads this default export as the config entry point; WebStorm's unused-export warning is a false positive.
// noinspection JSUnusedGlobalSymbols
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/tell-booth-duel/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173/tell-booth-duel/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
