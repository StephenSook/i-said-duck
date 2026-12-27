import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{reader,contracts,web,scripts,spec}/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Measured on Pravin's Windows laptop: 7 workers ran past the 5 second limit, 4 did not and finished sooner.
    ...(process.platform === 'win32' && { maxWorkers: 4 }),
  },
})
