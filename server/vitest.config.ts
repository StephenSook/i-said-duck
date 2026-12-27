import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const TABLES = await readD1Migrations('./migrations')

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' }, miniflare: { bindings: { TABLES } } })],
  test: { include: ['test/**/*.test.ts'], setupFiles: ['test/tables.ts'] },
})
