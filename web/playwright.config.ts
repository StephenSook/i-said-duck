import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '4179'
const baseURL = `http://127.0.0.1:${port}`

const engine = process.env.E2E_ENGINE ?? 'chromium'
if (engine !== 'chromium' && engine !== 'webkit' && engine !== 'firefox') throw new Error('Unknown browser')

const laptop = { name: 'laptop', use: { viewport: { width: 1366, height: 768 } } }
const touch = (name: string, width: number, height: number) => ({
  name, use: { viewport: { width, height }, hasTouch: true, isMobile: true },
})
const phone = touch('phone', 390, 844)
const projects = {
  chromium: [
    laptop, // size 1
    phone, // size 2
    touch('small-phone', 360, 640), // size 3
  ],
  webkit: [laptop, phone, touch('tablet', 820, 1180)],
  firefox: [laptop],
}

export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'look-rules.spec.ts', // it has its own job and its own config
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  reporter: 'list',
  use: { browserName: engine, baseURL, trace: 'retain-on-failure' },
  webServer: { command: `pnpm exec vite preview --bypass-lock --port ${port} --strictPort --host 127.0.0.1`, url: baseURL, reuseExistingServer: false },
  projects: projects[engine],
})
