import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '4179'
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'look-rules.spec.ts', // it has its own job and its own config
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: { command: `pnpm exec vite preview --port ${port} --strictPort --host 127.0.0.1`, url: baseURL, reuseExistingServer: false },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1366, height: 768 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'small-phone', use: { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true } },
  ],
})
