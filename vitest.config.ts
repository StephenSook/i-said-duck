import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{reader,contracts,web,scripts,spec}/**/*.test.{ts,tsx}', 'core/wasm/*.test.ts'],
    environment: 'node',
    // Measured on Pravin's Windows laptop: 4 workers finish sooner than 7, and the slowest curve tests still take 4 to 6 seconds.
    // With the whole push check running beside them, a few pass 15 seconds, and more so on Node 22, which CI runs.
    // So Windows gets 30 seconds a test, and 30 for its setup. Every other computer keeps its usual limits.
    ...(process.platform === 'win32' && { maxWorkers: 4, testTimeout: 30_000, hookTimeout: 30_000 }),
  },
})
