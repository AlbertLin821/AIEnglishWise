import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const testDatabase = process.env.E2E_DATABASE_URL;
if (!testDatabase) throw new Error('Set E2E_DATABASE_URL to an isolated local database before running E2E tests');
const testUrl = new URL(testDatabase);
if (!['localhost', '127.0.0.1', 'db'].includes(testUrl.hostname) || !/(?:_test|test_|audit)/i.test(testUrl.pathname)) throw new Error('E2E requires an isolated local test database');
const apiOrigin = process.env.E2E_API_URL || 'http://127.0.0.1:3107';
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5192';
const loginOrigin = process.env.E2E_LOGIN_URL || 'http://127.0.0.1:5193';
for (const origin of [baseURL, loginOrigin, apiOrigin]) {
  const { hostname, protocol } = new URL(origin);
  if (protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(hostname)) throw new Error('E2E servers must be local');
}

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.join(clientDir, '..', 'server');

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: path.join(clientDir, 'tests/e2e/global-setup.ts'),
  timeout: 30_000,
  expect: {
    timeout: 5000,
  },
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }]],
  webServer: [
    {
      command: 'npm run start:dev',
      cwd: serverDir,
      env: { DATABASE_URL: testDatabase, DIRECT_URL: testDatabase, DB_URL: testDatabase, PORT: new URL(apiOrigin).port, JWT_SECRET: 'writewise-isolated-audit-secret', OPENAI_API_KEY: '', NKUST_AI_API_KEY: '', CHINESE_AI_API_KEY: '', GEMINI_API_KEY: '', CORS_ORIGINS: baseURL },
      url: apiOrigin,
      timeout: 180_000,
      reuseExistingServer: true,
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${new URL(loginOrigin).port} --strictPort`,
      cwd: path.join(clientDir, '../speaking/apps/web'),
      url: loginOrigin + '/speaking/',
      timeout: 120_000,
      reuseExistingServer: true,
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${new URL(baseURL).port}`,
      cwd: clientDir,
      env: { VITE_API_URL: '/', WRITING_API_TARGET: apiOrigin, SPEAKING_WEB_TARGET: loginOrigin },
      url: baseURL,
      timeout: 120_000,
      reuseExistingServer: true,
    },
  ],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    },
    // Uncomment to add other browsers
    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },
    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },
  ],
});
