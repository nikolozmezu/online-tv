import { defineConfig } from '@playwright/test';

const baseURL = process.env.TV_URL || 'http://127.0.0.1:4199/online-tv/';
export default defineConfig({
  testDir: './test',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 45000,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL, channel: process.env.TV_BROWSER || 'chrome', headless: true,
    viewport: { width: 1280, height: 720 },
    locale: 'ka-GE', timezoneId: 'Asia/Tbilisi',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.TV_URL ? undefined : {
    command: 'node scripts/serve.mjs', env: { PORT: '4199' },
    url: baseURL, timeout: 15000, reuseExistingServer: !process.env.CI,
  },
});
