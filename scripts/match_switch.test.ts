import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { pondClips } from '../web/src/habits/testing.ts'
import { clipListing } from '../web/src/source/clips.ts'
import { names } from '../web/src/source/read.ts'
import type { Database } from './match_db.ts'
import { checkSite, matchSwitch as run, type Tools } from './match_switch.ts'

// A day on which match files may be on, so these tests do not change their mind when judging ends.
beforeEach(() => { vi.useFakeTimers({ now: Date.UTC(2027, 0, 15), toFake: ['Date'] }) })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
const secret = (code: string | null = null) => {
  const kept = { code, copied: '' }
  return { kept, read: () => kept.code, write(next: string) { kept.code = next }, copy(text: string) { kept.copied = text } }
}
const matchSwitch = (args: string[], tools: Omit<Tools, 'secret'>) => run(args, { secret: secret(), ...tools })
const fake = (mode?: string) => vi.fn<Database>((sql) => sql.startsWith('SELECT name') ? [{ name: 'MATCH_VERSION', value: 'v1' }, ...mode ? [{ name: 'DATA_MODE', value: mode }] : []]
  : sql.startsWith('SELECT version') ? [{ version: 'v1', files: 10, size: 5 }] : sql.startsWith('SELECT count') ? [{ n: 2 }] : [])

test('the server gives an address to exactly the files the site reads', () => {
  const list = /SOLO_FILES = \[(.*)\]/.exec(readFileSync('server/src/match.ts', 'utf8'))![1]!
  const served = list.match(/[a-z/]+/g)!
  const required = Object.values(names)
  expect(served.sort()).toEqual((served.includes('season/clips') ? [...required, 'season/clips'] : required).sort())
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
  for (const args of [['on'], [], ['match'], ['Judges'], ['constructor'], ['judges', 'extra'], ['made-up', '--now'], ['judge-link'], ['judge-link', 'https://duck.test', 'new'], ['check', 'https://duck.test'], ['check', 'match', 'https://duck.test']]) {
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

const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex')
/** Keeps the fingerprint of the link as the real database does. `fault` breaks the next write before or after it is kept. */
const linkBase = () => {
  const kept = { print: null as string | null, fault: null as null | 'before' | 'after', writes: 0 }
  const db = vi.fn<Database>((sql) => {
    if (sql.startsWith('SELECT')) return kept.print ? [{ name: 'JUDGE_LINK', value: kept.print }] : []
    const { fault } = kept
    kept.fault = null
    if (fault === 'before') throw Error('private')
    kept.print = /SELECT 'JUDGE_LINK', '([0-9a-f]{64})' WHERE true/.exec(sql)![1]!
    kept.writes++
    if (fault === 'after') throw Error('private')
    return []
  })
  return { kept, db }
}

test('the judge link goes to the clipboard, its fingerprint to the database, and the code to nobody else', async () => {
  const mac = secret()
  const { kept, db } = linkBase()
  const say = vi.fn()
  const link = (...more: string[]) => run(['judge-link', 'https://duck.test/some/page', ...more], { db, say, secret: mac })
  const works = () => {
    expect(mac.kept.code).toMatch(/^[\w-]{22}$/)
    expect(mac.kept.copied).toBe('https://duck.test/judges#' + mac.kept.code)
    expect(kept.print).toBe(fingerprint(mac.kept.code!))
    expect(db.mock.calls.join() + say.mock.calls.join()).not.toContain(mac.kept.code)
  }
  expect(await link()).toBe(0)
  works()
  const first = mac.kept.code
  mac.kept.copied = ''
  expect(await link()).toBe(0)
  works()
  expect([mac.kept.code, kept.writes]).toEqual([first, 1])
  expect(say.mock.calls.at(-1)![0]).toMatch(/^The same judge link/)
  expect(await link('--new')).toBe(0)
  works()
  expect(mac.kept.code).not.toBe(first)
  expect(say.mock.calls.at(-1)![0]).toBe('Every older judge link has stopped working.')
})

test('after every fault the printed words lead to a link that works', async () => {
  for (const start of ['none', 'a link in use'] as const) for (const [fault, said, next] of [
    ['before', 'The site did not confirm the new link. Run this again with --new.', ['--new']],
    ['after', 'The site did not confirm the new link. Run this again with --new.', ['--new']],
    ['copy', 'The link works, but it did not reach your clipboard. Run this again without --new.', []],
  ] as const) {
    const mac = secret()
    const { kept, db } = linkBase()
    const link = (tools = mac, ...more: string[]) => run(['judge-link', 'https://duck.test', ...more], { db, say, secret: tools })
    const say = vi.fn()
    if (start !== 'none') expect(await link()).toBe(0)
    say.mockClear()
    if (fault !== 'copy') kept.fault = fault
    expect(await link(fault === 'copy' ? { ...mac, copy() { throw Error('private') } } : mac, '--new')).toBe(1)
    expect(say.mock.calls[0]).toEqual([said])
    expect(say.mock.calls.join()).not.toContain('private')
    expect(await link(mac, ...next)).toBe(0)
    expect(kept.print).toBe(fingerprint(mac.kept.code!))
    expect(mac.kept.copied).toBe('https://duck.test/judges#' + mac.kept.code)
  }
  // A Keychain that did not keep it must not leave a link that works and that nobody has.
  const { kept, db } = linkBase()
  const say = vi.fn()
  expect(await run(['judge-link', 'https://duck.test'], { db, say, secret: { ...secret(), write() {} } })).toBe(1)
  expect([kept.writes, say.mock.calls[0]![0]]).toEqual([0, 'The Keychain did not keep the new code. The site was not changed.'])
})

test('a code that somebody took off the site by hand never comes back from this Mac', async () => {
  const leaked = 'leaked-code-of-22-char'
  // Another link made by hand, the link only deleted (step 1 of the page), and a Mac that never had one.
  for (const [mac, print] of [[secret(leaked), fingerprint('made by hand')], [secret(leaked), null], [secret(), fingerprint('made by hand')]] as const) {
    const { kept, db } = linkBase()
    const say = vi.fn()
    const before = { ...mac.kept }
    kept.print = print
    expect(await run(['judge-link', 'https://duck.test'], { db, say, secret: mac })).toBe(1)
    expect(say.mock.calls[0]![0]).toMatch(/Nothing was changed\. Use --new/)
    expect([kept.print, kept.writes, mac.kept]).toEqual([print, 0, before])
    expect(await run(['judge-link', 'https://duck.test', '--new'], { db, say, secret: mac })).toBe(0)
    expect(kept.print).toBe(fingerprint(mac.kept.code!))
    expect(mac.kept.code).not.toBe(leaked)
  }
})

const root = mkdtempSync(join(tmpdir(), 'check-site-'))
test('the site check prints codes, sizes and the shape, and never what is in a file', async () => {
  for (const name of Object.values(names)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    copyFileSync(`content/made-up/${name}.json`, join(root, name))
  }
  const text = (name: string) => name === 'places' ? JSON.stringify({ madeUp: true, places: JSON.parse(readFileSync(join(root, name), 'utf8')) }) : readFileSync(join(root, name), 'utf8')
  // A room gets its maps without the rest of that file, as the server sends them.
  const floors = () => { const { madeUp, maps } = JSON.parse(text('maps')) as Record<string, unknown>; return JSON.stringify({ madeUp, maps }) }
  const match = (body: string) => body.replace(/"madeUp":\s*true/g, '"madeUp":false')
  const film = match(JSON.stringify(pondClips()))
  const clipIndex = clipListing(JSON.parse(film))
  const CODE = 'abcdefghijklmnopqrstu_'
  const JUDGE = 'j'.repeat(22)
  /** With `locked`, the site asks for the judge link. `leak` names one way in that somebody left open. */
  const site = (fault = '', locked = false) => (async (url: string | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(String(url))
    const pass = !locked || new Headers(init?.headers).get('cookie') === '__Host-judge=' + CODE
    const headers = { 'cache-control': fault === 'kept' ? 'public' : 'no-store', 'content-type': 'application/json', 'x-season-version': 'v1' }
    if (pathname === '/api/rooms') return new Response(JSON.stringify({ roomId: (pass || fault === 'stranger room' ? 'j' : 'p').repeat(22) }), { status: fault === 'no room' ? 500 : 201 })
    if (search) return new Response(JSON.stringify({ address: search === '?room=' + JUDGE ? `/solo/room-${JUDGE}/` : null }), { headers })
    const lent = pathname.match(/^\/solo\/room-j{22}\/(.+)\.json$/)?.[1]
    if (lent === 'season/clips') return new Response(null, { status: fault === 'room clips' ? 200 : 404, headers })
    if (lent) return new Response(fault === 'room maps' ? '{}' : lent === 'places' || lent === 'habits' ? '{}' : lent === 'maps' ? floors() : text(lent), { headers: { ...headers, 'x-season-version': 'room-' + JUDGE }, status: ['world', 'maps', 'places', ...fault === 'room habits' ? ['habits'] : []].includes(lent) ? 200 : 404 })
    if (pathname === '/solo/now') return new Response(JSON.stringify({ address: fault === 'off' || !pass ? null : '/solo/v1/' }), { headers })
    if (pathname.endsWith('/season/clips.json')) {
      const open = fault === 'open clips' || (pass && ['clips', 'bad clips', 'spare clips'].includes(fault))
      return new Response(fault === 'bad clips' ? '{}' : film, { status: open ? 200 : 404, headers })
    }
    if (!pass && !(fault === 'open file' && pathname.endsWith('/answers.json'))) return new Response(null, { status: 404, headers })
    const name = pathname.match(/^\/solo\/v1\/(.+)\.json$/)?.[1] ?? ''
    if (name === 'season/habits' && fault.includes('clips')) {
      return Response.json({ ...JSON.parse(match(text(name))), ...(fault !== 'spare clips' && { clipIndex }) }, { headers })
    }
    if (fault === 'rooms' && name === 'rooms') return new Response('{}', { headers })
    if (!Object.values(names).includes(name)) return new Response(null, { status: 404, headers })
    if (fault.includes('clips')) return new Response(match(text(name)), { headers })
    return new Response(fault === 'shape' && name === 'maps' ? '{"madeUp":true}' : text(name), { headers })
  }) as typeof fetch
  const run = async (fault = '', locked = false, wanted = fault === 'off' ? 'made-up' : locked ? 'judges' : 'everyone') => {
    const say = vi.fn()
    return { code: await checkSite(wanted, 'https://duck.test', say, site(fault, locked), locked ? CODE : null), said: say.mock.calls.flat() as string[] }
  }
  const good = await run()
  expect(good.code).toBe(0)
  expect(good.said.slice(-2)).toEqual(['Shape: right', 'All good.'])
  for (const line of good.said) expect(line).toMatch(/^(\/solo\/now 200 \d+ bytes, match files on|Everyone sees match files, with or without the judge link\.|[a-z/]+\.json 200 \d+ bytes|Shape: right|All good\.)$/)
  for (const fault of ['shape', 'kept', 'rooms']) expect((await run(fault)).code, fault).toBe(1)
  expect(await run('off')).toEqual({ code: 0, said: ['/solo/now 200 16 bytes, made-up files'] })

  const withClips = await run('clips', true)
  expect(withClips.code).toBe(0)
  expect(withClips.said).toContain('season/clips.json 200 ' + Buffer.byteLength(film) + ' bytes')
  for (const fault of ['bad clips', 'missing clips', 'spare clips']) expect((await run(fault, true)).code).toBe(1)
  const behind = await run('', true)
  expect(behind).toEqual({ code: 0, said: [good.said[0], 'Without the judge link: closed.', ...good.said.slice(2)] })
  for (const [leak, said] of [
    ['open clips', 'season/clips.json answered 200 without the judge link.'],
    ['room clips', "season/clips.json answered 200 for a phone in a judge's room."],
    ['open file', 'answers.json answered 200 without the judge link.'],
    ['stranger room', 'A room opened without the judge link has match rounds.'],
    ['room habits', "habits.json answered 200 for a phone in a judge's room."],
    ['room maps', "A phone in a judge's room cannot read its maps."],
    ['no room', 'A room did not open.'],
  ] as const) {
    const found = await run(leak, true)
    expect([found.code, found.said[1], found.said.includes('Without the judge link: closed.')]).toEqual([1, said, false])
  }
  // The right state is part of the check. A site that is open to everybody is not a pass when only judges should get in.
  expect(await run('', false, 'judges')).toEqual({ code: 1, said: [good.said[0], 'NOT judges. The site is everyone. This Mac has no judge link yet.'] })
  expect(await run('', true, 'everyone')).toEqual({ code: 1, said: [good.said[0], 'NOT everyone. The site is judges.'] })
  expect((await run('off', true, 'judges')).said[1]).toBe('NOT judges. The site is made-up.')
  expect((await run('', true, 'made-up')).code).toBe(1)
  rmSync(root, { recursive: true, force: true })
})

test('even a stale address cannot make the switch check download rounds after closing', async () => {
  vi.setSystemTime(Date.UTC(2027, 1, 4))
  const get = vi.fn(async () => Response.json({ address: '/solo/v1/' }))
  expect(await checkSite('everyone', 'https://duck.test', vi.fn(), get)).toBe(1)
  expect(get).toHaveBeenCalledOnce()
})
