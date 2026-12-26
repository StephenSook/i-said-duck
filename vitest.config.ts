import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['{reader,contracts,web,scripts}/**/*.test.{ts,tsx}'], environment: 'node' },
})
