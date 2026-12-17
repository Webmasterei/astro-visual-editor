import { defineConfig } from '@playwright/test';

// Same demo as playwright.options.config.ts with routeField.automaticMatch set
// to route-file (AVE_DEMO_PROFILE=route-file). The options profile keeps
// covering the default, where a text from any file is matched. Override
// PW_ROUTE_FILE_PORT per worktree, exactly like PW_PORT in playwright.config.ts.
const port = Number(process.env.PW_ROUTE_FILE_PORT ?? 4359);
const portOverridden = process.env.PW_ROUTE_FILE_PORT !== undefined;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /route-file\.spec\.ts/u,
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
    env: { AVE_DEMO_PROFILE: 'route-file' },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
