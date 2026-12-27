import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.',
  testMatch: 'marks.spec.ts',
  use: { baseURL: 'http://localhost:5216', launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: {
    command: 'pnpm --filter web exec vite ../tools/marks --port 5216 --strictPort --bypass-lock',
    url: 'http://localhost:5216',
    cwd: '../..',
  },
})
