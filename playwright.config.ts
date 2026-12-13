import { defineConfig, devices } from '@playwright/test';

// The app mostly runs on an Android tablet in landscape, and must stay
// comfortable on a phone: every test runs on these three screens.
const android = devices['Pixel 7'];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI machines render WebGL in software: run one test at a time.
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4174/',
    trace: 'retain-on-failure',
    // Straight to Bravo at the end of a game: the celebration has its own tests.
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'tablet-landscape',
      use: { ...android, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
    },
    {
      name: 'tablet-portrait',
      use: { ...android, viewport: { width: 800, height: 1280 }, deviceScaleFactor: 2 },
    },
    {
      name: 'phone',
      use: { ...android, viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4174 --strictPort --bypass-lock',
    url: 'http://localhost:4174/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
