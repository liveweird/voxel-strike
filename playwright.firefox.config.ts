import { defineConfig, devices } from '@playwright/test';

import baseConfig from './playwright.config';

const outputDir = `test-results/firefox-${process.env.HOSTNAME ?? 'local'}`;
const headedDiagnostic = process.env.VOXEL_STRIKE_FIREFOX_HEADED === '1';

/** Focused production compatibility checks for the pinned Firefox build. */
export default defineConfig({
  ...baseConfig,
  testMatch: [
    '**/production-security.spec.ts',
    '**/flight-range.spec.ts',
    '**/sortie.spec.ts',
    '**/sortie-save.spec.ts',
  ],
  grep: /(?:serves the checked production game under its CSP with immutable JavaScript and WASM assets|flies, aims independently, pauses, hovers and restarts through the flight entry|deploys a seed, fires both weapons, edits terrain, pauses and restarts|autosaves edited terrain and resources, reloads and imports a portable replay)/,
  outputDir,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'line',
  projects: [
    {
      name: 'firefox-production-smoke',
      use: { ...devices['Desktop Firefox'], headless: !headedDiagnostic },
    },
  ],
});
