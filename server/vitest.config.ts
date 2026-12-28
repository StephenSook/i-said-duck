import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const TABLES = await readD1Migrations('./migrations')

// No server test opens a page. `pnpm check` replaces web/dist while these tests start, so they never look at it.
const assets = { directory: import.meta.dirname + '/http' }

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' }, miniflare: { bindings: { TABLES }, assets } })],
  test: { include: ['test/**/*.test.ts'], setupFiles: ['test/tables.ts'] },
})
