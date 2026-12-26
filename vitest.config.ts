import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['{reader,contracts,web,scripts,spec}/**/*.test.{ts,tsx}'], environment: 'node' },
})
