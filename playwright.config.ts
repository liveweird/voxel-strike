import { defineConfig, devices } from '@playwright/test';

const isCi = Boolean(process.env.CI);
const externalTestUrl = process.env.VOXEL_STRIKE_TEST_URL;

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  workers: 1,
  reporter: isCi ? [['line'], ['html', { open: 'never' }]] : 'line',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: externalTestUrl ?? 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: externalTestUrl
    ? undefined
    : {
        command: 'pnpm --filter @voxel-strike/game preview',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: !isCi,
        timeout: 30_000,
      },
});
