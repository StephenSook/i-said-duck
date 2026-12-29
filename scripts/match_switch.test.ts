import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, expect, test, vi } from 'vitest'
import { names } from '../web/src/source/read.ts'
import type { Database } from './match_db.ts'
import { checkSite, matchSwitch as run, type Tools } from './match_switch.ts'

afterEach(() => { vi.restoreAllMocks() })
const secret = (code: string | null = null) => {
  const kept = { code, copied: '' }
  return { kept, read: () => kept.code, write(next: string) { kept.code = next }, copy(text: string) { kept.copied = text } }
}
const matchSwitch = (args: string[], tools: Omit<Tools, 'secret'>) => run(args, { secret: secret(), ...tools })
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
  // A build from before the lock knows only `match`. So for it, `judges` means off.
  for (const [word, mode] of [['judges', 'judges'], ['everyone', 'match'], ['made-up', 'made-up']] as const) {
    const db = fake(mode)
    expect(await matchSwitch([word], { db, say: vi.fn() })).toBe(0)
    expect(db.mock.calls[0]).toEqual([expect.stringContaining(`SELECT 'DATA_MODE', '${mode}' WHERE true`), '--remote'])
  }
  for (const args of [['on'], [], ['match'], ['Judges'], ['constructor'], ['judges', 'extra'], ['made-up', '--now'], ['judge-link'], ['judge-link', 'https://duck.test', 'new']]) {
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
  expect(say.mock.calls.flat()).toEqual(['Switch: match files for everyone', 'Judge link: none, so it opens for nobody', 'Version v1, in use: 10 files, 5 bytes', 'Saved sessions from match rooms: 2'])
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 1, 4))
  await matchSwitch(['status'], { db: fake('match'), say })
  expect(say.mock.calls.flat()).toContain('Switch: on, but judging is over, so made-up files')
  vi.restoreAllMocks()
  await matchSwitch(['status'], { db: fake('judges'), say })
  expect(say.mock.calls.flat()).toContain('Switch: match files for people with the judge link')
  const db = fake()
  await matchSwitch(['delete-everything'], { db, say })
  expect(db.mock.calls[0]![0]).toContain('UPDATE match_versions SET ready = -1;')
  for (const line of db.mock.calls[0]![0].split('\n').filter((l) => l.includes('session'))) expect(line).toContain('from_match = 1')
})

test('the judge link goes to the clipboard, its fingerprint to the database, and the code to nobody else', async () => {
  const place = secret()
  const say = vi.fn()
  const make = async (...more: string[]) => {
    const db = fake()
    expect(await run(['judge-link', 'https://duck.test/some/page', ...more], { db, say, secret: place })).toBe(0)
    const code = place.kept.code!
    expect(code).toMatch(/^[\w-]{22}$/)
    expect(place.kept.copied).toBe('https://duck.test/solo/judge/' + code)
    expect(db.mock.calls).toEqual([[expect.stringContaining(`SELECT 'JUDGE_LINK', '${createHash('sha256').update(code).digest('hex')}' WHERE true`), '--remote']])
    expect(db.mock.calls.join() + say.mock.calls.join()).not.toContain(code)
    return code
  }
  const first = await make()
  expect(await make()).toBe(first)
  expect(say.mock.calls.at(-1)![0]).toMatch(/^The same judge link/)
  expect(await make('--new')).not.toBe(first)
  expect(say.mock.calls.at(-1)![0]).toBe('Every older judge link has stopped working.')
  // A Keychain that did not keep it must not leave a link that works and that nobody has.
  const db = fake()
  expect(await run(['judge-link', 'https://duck.test'], { db, say, secret: { ...secret(), write() {} } })).toBe(1)
  expect(db).not.toHaveBeenCalled()
})

const root = mkdtempSync(join(tmpdir(), 'check-site-'))
test('the site check prints codes, sizes and the shape, and never what is in a file', async () => {
  for (const name of Object.values(names)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    copyFileSync(`content/made-up/${name}.json`, join(root, name))
  }
  const text = (name: string) => name === 'places' ? JSON.stringify({ madeUp: true, places: JSON.parse(readFileSync(join(root, name), 'utf8')) }) : readFileSync(join(root, name), 'utf8')
  const CODE = 'abcdefghijklmnopqrstu_'
  /** With `locked`, the site asks for the judge link. `leak` names one way in that somebody left open. */
  const site = (fault = '', locked = false) => (async (url: string | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(String(url))
    const pass = !locked || new Headers(init?.headers).get('cookie') === '__Host-judge=' + CODE
    const headers = { 'cache-control': fault === 'kept' ? 'public' : 'no-store', 'content-type': 'application/json', 'x-season-version': 'v1' }
    if (pathname === '/api/rooms') return new Response(JSON.stringify({ roomId: pass || fault === 'stranger room' ? 'judge' : 'plain' }), { status: 201 })
    if (search) return new Response(JSON.stringify({ address: search === '?room=judge' ? '/solo/room-judge/' : null }), { headers })
    const lent = pathname.match(/^\/solo\/room-judge\/(.+)\.json$/)?.[1]
    if (lent) return new Response('{}', { status: ['world', 'maps', 'places', ...fault === 'room habits' ? ['habits'] : []].includes(lent) ? 200 : 404 })
    if (pathname === '/solo/now') return new Response(JSON.stringify({ address: fault === 'off' || !pass ? null : '/solo/v1/' }), { headers })
    if (!pass && !(fault === 'open file' && pathname.endsWith('/answers.json'))) return new Response(null, { status: 404, headers })
    const name = pathname.match(/^\/solo\/v1\/(.+)\.json$/)?.[1] ?? ''
    if (fault === 'rooms' && name === 'rooms') return new Response('{}', { headers })
    if (!Object.values(names).includes(name)) return new Response(null, { status: 404, headers })
    return new Response(fault === 'shape' && name === 'maps' ? '{"madeUp":true}' : text(name), { headers })
  }) as typeof fetch
  const run = async (fault = '', locked = false) => {
    const say = vi.fn()
    return { code: await checkSite('https://duck.test', say, site(fault, locked), locked ? CODE : null), said: say.mock.calls.flat() as string[] }
  }
  const good = await run()
  expect(good.code).toBe(0)
  expect(good.said.slice(-2)).toEqual(['Shape: right', 'All good.'])
  for (const line of good.said) expect(line).toMatch(/^(\/solo\/now 200 \d+ bytes, match files on|Everyone sees match files, with or without the judge link\.|[a-z/]+\.json 200 \d+ bytes|Shape: right|All good\.)$/)
  for (const fault of ['shape', 'kept', 'rooms']) expect((await run(fault)).code, fault).toBe(1)
  expect(await run('off')).toEqual({ code: 0, said: ['/solo/now 200 16 bytes, made-up files'] })

  const behind = await run('', true)
  expect(behind).toEqual({ code: 0, said: [good.said[0], 'Without the judge link: closed.', ...good.said.slice(2)] })
  for (const [leak, said] of [
    ['open file', 'answers.json answered 200 without the judge link.'],
    ['stranger room', 'A room opened without the judge link has match rounds.'],
    ['room habits', "habits.json answered 200 for a phone in a judge's room."],
  ] as const) {
    const found = await run(leak, true)
    expect([found.code, found.said[1], found.said.includes('Without the judge link: closed.')]).toEqual([1, said, false])
  }
  rmSync(root, { recursive: true, force: true })
})
