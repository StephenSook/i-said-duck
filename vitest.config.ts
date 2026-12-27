import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{reader,contracts,web,scripts,spec}/**/*.test.{ts,tsx}', 'core/wasm/*.test.ts'],
    environment: 'node',
    // Measured on Pravin's Windows laptop: 4 workers finish sooner than 7, and the slowest curve tests still take 4 to 6 seconds.
    // So Windows gets 15 seconds a test. Every other computer keeps the usual 5.
    ...(process.platform === 'win32' && { maxWorkers: 4, testTimeout: 15_000 }),
  },
})
