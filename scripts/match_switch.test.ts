import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { names } from '../web/src/source/read.ts'
import type { Database } from './match_db.ts'
import { checkSite, matchSwitch } from './match_switch.ts'

afterEach(() => { vi.restoreAllMocks() })
const fake = (mode?: string) => vi.fn<Database>((sql) => sql.startsWith('SELECT name') ? [{ name: 'MATCH_VERSION', value: 'v1' }, ...mode ? [{ name: 'DATA_MODE', value: mode }] : []]
  : sql.startsWith('SELECT version') ? [{ version: 'v1', files: 10, size: 5 }] : sql.startsWith('SELECT count') ? [{ n: 2 }] : [])

test('the server gives an address to exactly the files the site reads', () => {
  const list = /SOLO_FILES = \[(.*)\]/.exec(readFileSync('server/src/match.ts', 'utf8'))![1]!
  expect(list.match(/[a-z/]+/g)!.sort()).toEqual(Object.values(names).sort())
})
test('only rooms and match files run our server code, so every page is a plain file', () => {
  const config = readFileSync('server/wrangler.jsonc', 'utf8')
  expect(JSON.parse(/"run_worker_first": (\[.*\])/.exec(config)![1]!)).toEqual(['/api/*', '/solo/*'])
  expect(readFileSync('server/src/index.ts', 'utf8')).not.toContain('ASSETS.fetch')
})
test('one command turns it on or off, and only the exact words work', async () => {
  for (const mode of ['match', 'made-up']) {
    const db = fake(mode)
    expect(await matchSwitch([mode], { db, say: vi.fn() })).toBe(0)
    expect(db.mock.calls[0]).toEqual([expect.stringContaining(`SELECT 'DATA_MODE', '${mode}' WHERE true`), '--remote'])
  }
  for (const args of [['on'], [], ['Match'], ['match', 'extra'], ['made-up', '--now']]) {
    const db = fake()
    expect(await matchSwitch(args, { db, say: vi.fn() })).toBe(1)
    expect(db).not.toHaveBeenCalled()
  }
})
test('a switch that did not go off says so', async () => {
  const say = vi.fn()
  expect(await matchSwitch(['made-up'], { say, db: () => { throw Error('private') } })).toBe(1)
  expect(say.mock.calls.join()).toMatch(/^NOT switched off/)
  expect(say.mock.calls.join()).not.toContain('private')
})
test('status names the end of judging, and delete touches match rows only', async () => {
  const say = vi.fn()
  await matchSwitch(['status'], { db: fake('match'), say })
  expect(say.mock.calls.flat()).toEqual(['Switch: match files', 'Version v1, in use: 10 files, 5 bytes', 'Saved sessions from match rooms: 2'])
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 1, 4))
  await matchSwitch(['status'], { db: fake('match'), say })
  expect(say.mock.calls.flat()).toContain('Switch: match, but judging is over, so made-up files')
  const db = fake()
  await matchSwitch(['delete-everything'], { db, say })
  expect(db.mock.calls[0]![0]).toContain('UPDATE match_versions SET ready = -1;')
  for (const line of db.mock.calls[0]![0].split('\n').filter((l) => l.includes('session'))) expect(line).toContain('from_match = 1')
})

const root = mkdtempSync(join(tmpdir(), 'check-site-'))
test('the site check prints codes, sizes and the shape, and never what is in a file', async () => {
  for (const name of Object.values(names)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    copyFileSync(`content/made-up/${name}.json`, join(root, name))
  }
  const text = (name: string) => name === 'places' ? JSON.stringify({ madeUp: true, places: JSON.parse(readFileSync(join(root, name), 'utf8')) }) : readFileSync(join(root, name), 'utf8')
  const site = (fault = '') => (async (url: string | URL) => {
    const { pathname } = new URL(String(url))
    const headers = { 'cache-control': fault === 'kept' ? 'public' : 'no-store', 'content-type': 'application/json', 'x-season-version': 'v1' }
    if (pathname === '/solo/now') return new Response(JSON.stringify({ address: fault === 'off' ? null : '/solo/v1/' }), { headers })
    const name = pathname.match(/^\/solo\/v1\/(.+)\.json$/)?.[1] ?? ''
    if (fault === 'rooms' && name === 'rooms') return new Response('{}', { headers })
    if (!Object.values(names).includes(name)) return new Response(null, { status: 404, headers })
    return new Response(fault === 'shape' && name === 'maps' ? '{"madeUp":true}' : text(name), { headers })
  }) as typeof fetch
  const run = async (fault = '') => { const say = vi.fn(); return { code: await checkSite('https://duck.test', say, site(fault)), said: say.mock.calls.flat() as string[] } }
  const good = await run()
  expect(good.code).toBe(0)
  expect(good.said.slice(-2)).toEqual(['Shape: right', 'All good.'])
  for (const line of good.said) expect(line).toMatch(/^(\/solo\/now 200 \d+ bytes, match files on|[a-z/]+\.json 200 \d+ bytes|Shape: right|All good\.)$/)
  for (const fault of ['shape', 'kept', 'rooms']) expect((await run(fault)).code, fault).toBe(1)
  expect(await run('off')).toEqual({ code: 0, said: ['/solo/now 200 16 bytes, made-up files'] })
  rmSync(root, { recursive: true, force: true })
})
