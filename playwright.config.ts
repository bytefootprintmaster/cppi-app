import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/**
 * The admin session captured by `e2e/auth.setup.ts`. Every workflow spec starts
 * from this so only the login spec pays the cost of driving the sign-in form.
 */
const STORAGE_STATE = fileURLToPath(new URL('./e2e/.auth/admin.json', import.meta.url))

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8787'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // The specs share one live workspace, so run them one at a time in order.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    // Headed on purpose: these flows are meant to be watched as they run.
    headless: false,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000
  },
  projects: [
    // 1. Sign in once and reuse the token for every authenticated spec.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    // 2. The sign-in workflow runs logged out, on purpose.
    { name: 'login', testMatch: /login\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    // 3. Everything else runs as the signed-in admin.
    {
      name: 'chromium',
      testIgnore: [/auth\.setup\.ts/, /login\.spec\.ts/],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE }
    }
  ],
  webServer: {
    // Reuse the already-running server; only start one if nothing is listening.
    command: 'npm start',
    url: `${BASE_URL}/api/config`,
    reuseExistingServer: true,
    timeout: 120_000
  }
})
