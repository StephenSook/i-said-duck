import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const TABLES = await readD1Migrations('./migrations')

// No server test opens a page. `pnpm check` replaces web/dist while these tests start, so they never look at it.
const assets = { directory: import.meta.dirname + '/http' }

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' }, miniflare: { bindings: { TABLES }, assets } })],
  test: {
    include: ['test/**/*.test.ts'], setupFiles: ['test/tables.ts'],
    // As in the other tests: Pravin's Windows laptop needs more time while `pnpm check` runs everything at once. Every other computer keeps the usual 5 seconds.
    // Without a cap, that laptop starts up to 13 workers beside the other checks, and a test of 1 second once passed 15. So Windows gets 4, as in the other tests.
    ...(process.platform === 'win32' && { maxWorkers: 4, testTimeout: 15_000 }),
  },
})
