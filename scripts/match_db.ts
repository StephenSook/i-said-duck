// How the data commands talk to the database. Nothing here ever prints what Wrangler says, because that can hold match data.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Place = '--remote' | '--local'
/** Runs SQL and gives back the rows of the last question. */
export type Database = (sql: string, place: Place) => Record<string, unknown>[]

export const quote = (text: string) => `'${text.replaceAll("'", "''")}'`
/** Without `only`, always. */
export const set = (name: string, value: string, only = 'true') =>
  `INSERT INTO settings (name, value) SELECT ${quote(name)}, ${quote(value)} WHERE ${only} ON CONFLICT (name) DO UPDATE SET value = excluded.value;`

function wrangler(args: string[]): string {
  const result = spawnSync(['pnpm', '--filter', 'server', 'exec', 'wrangler', 'd1', 'execute', 'DB', ...args].join(' '), {
    shell: true, encoding: 'utf8', maxBuffer: 64_000_000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  })
  if (result.error || result.status !== 0) throw Error('The database did not take it.')
  return result.stdout
}
export const database: Database = (sql, place) => {
  // SQL goes through a private file, never through the command line, where other programs could read it.
  const dir = mkdtempSync(join(tmpdir(), 'duck-data-'))
  const file = join(dir, 'step.sql')
  try {
    writeFileSync(file, sql, { mode: 0o600 })
    if (!/^SELECT\b/.test(sql)) { wrangler([place, '--yes', '--file', `"${file}"`]); return [] }
    // Questions hold no match data. A file gives no rows back from the live database, so they go as a command.
    const said = wrangler([place, '--yes', '--json', '--command', `"${sql}"`])
    return (JSON.parse(said.slice(said.indexOf('['))) as { results: Record<string, unknown>[] }[]).at(-1)!.results
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
