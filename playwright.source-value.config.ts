import { defineConfig } from '@playwright/test';

// Same demo as playwright.options.config.ts with allowSourceValueEditing
// turned on (AVE_DEMO_PROFILE=source-value). The options profile keeps
// covering the default, where a text with nested markup stays protected.
// Override PW_SOURCE_VALUE_PORT per worktree, exactly like PW_PORT in
// playwright.config.ts.
const port = Number(process.env.PW_SOURCE_VALUE_PORT ?? 4360);
const portOverridden = process.env.PW_SOURCE_VALUE_PORT !== undefined;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /source-value\.spec\.ts/u,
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
    env: { AVE_DEMO_PROFILE: 'source-value' },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
