import { defineConfig } from '@playwright/test';

// Opt-in options (routeField, seoFields, …) change discovery, so they run
// against a second demo server started with AVE_DEMO_PROFILE=options. The
// main suite keeps describing the default behaviour. Override
// PW_OPTIONS_PORT per worktree, exactly like PW_PORT in playwright.config.ts.
const port = Number(process.env.PW_OPTIONS_PORT ?? 4358);
const portOverridden = process.env.PW_OPTIONS_PORT !== undefined;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /options\.spec\.ts/u,
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run build && ASTRO_DEV_BACKGROUND=1 npm run dev --workspace astro-visual-editor-demo -- --host localhost --port ${port} --force`,
    url: `http://localhost:${port}`,
    timeout: 60_000,
    reuseExistingServer: portOverridden ? false : !process.env.CI,
    env: { AVE_DEMO_PROFILE: 'options' },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
