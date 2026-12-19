import { defineConfig } from '@playwright/test';

// These specs intercept every API call. They need only the local UI, no login or database reset.
const baseURL = 'http://127.0.0.1:5592';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['practice_save.spec.ts', 'teacher_updates.spec.ts'],
  timeout: 45000,
  workers: 1,
  use: { baseURL, channel: 'chrome', screenshot: 'only-on-failure', serviceWorkers: 'block' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5592 --strictPort',
    url: baseURL,
    env: { VITE_API_URL: '/' },
  },
});
