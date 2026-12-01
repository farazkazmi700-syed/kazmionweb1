import { randomUUID } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'
import { browserRedisUrl, testEnv } from './scripts/test-services.mjs'

const googleEmail = (process.env.SELLERSCOPE_TEST_GOOGLE_EMAIL ??=
  'sellerscope.' + randomUUID() + '@gmail.com')
const baseURL = 'http://localhost:4173'
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  workers: 1,
  metadata: { googleEmail },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node apps/api/test/mock-google.mjs',
      url: 'http://127.0.0.1:4510/health',
      env: { MOCK_GOOGLE_EMAIL: googleEmail },
    },
    {
      command: 'node apps/api/dist/main.js',
      url: 'http://127.0.0.1:3100/api/v1/health/ready',
      env: {
        ...testEnv,
        REDIS_URL: browserRedisUrl,
        PUBLIC_ORIGIN: baseURL,
        PORT: '3100',
        GOOGLE_CLIENT_ID: 'sellerscope-e2e',
        GOOGLE_CLIENT_SECRET: 'e2e-fixture',
        GOOGLE_MOCK_ISSUER: 'http://127.0.0.1:4510',
      },
    },
    {
      command:
        'pnpm --filter @sellerscope/web exec vite preview --host 0.0.0.0 --port 4173 --strictPort',
      url: baseURL,
      env: { API_PROXY: 'http://127.0.0.1:3100' },
    },
  ],
})
