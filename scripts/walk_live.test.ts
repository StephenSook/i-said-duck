import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'
import { ENDS } from './ends.ts'
import { matchesOpen } from './made_up_only.ts'
import { address, onlyKnown, removeSaved, runParts } from './walk_live.ts'

it('takes one HTTPS origin or the exact local test address', () => {
  expect(address(['https://duck.example/'])).toBe('https://duck.example')
  expect(address(['http://127.0.0.1:4391'])).toBe('http://127.0.0.1:4391')
  for (const args of [[], ['https://duck.example', 'extra'], ...[
    'http://duck.example', 'http://localhost:4391', 'http://127.1:4391', 'http://127.0.0.1',
    'http://127.0.0.1:0', 'http://127.0.0.1:4391@duck.example', 'https://user@duck.example',
    'file:///tmp', 'https://duck.example/saved#secret', 'https://duck.example/?room=secret',
  ].map(url => [url])]) expect(address(args)).toBeNull()
})

it('plays in a made-up room, also when the pages show match files, and skips only what the site spoke of', () => {
  const known = new Set(['a', 'b'])
  for (const madeUp of [true, false]) {
    expect(onlyKnown([{ id: 'a' }, { id: 'b' }], known, madeUp)).toBe(true)
    expect(() => onlyKnown([], known, madeUp)).toThrow()
  }
  // One strange habit is enough to stay out.
  expect(onlyKnown([{ id: 'a' }, { id: 'x' }], known, false)).toBe(false)
  expect(() => onlyKnown([{ id: 'a' }, { id: 'x' }], known, true)).toThrow()
})

it('stops with one on an empty walk and reports every failed part without the browser error', async () => {
  const lines: string[] = []
  const print = (line: string) => lines.push(line)
  expect(await runParts([], print)).toBe(1)
  expect(lines).toEqual(['live walk failed: no parts'])
  lines.length = 0
  const plant = { madeUp: true, error: '/play?room=ROOM#SEAT coachKey=COACH /saved#SESSION trace-ROOM.zip SEAT.png' }
  const broken = async () => { throw Error(plant.error) }
  expect(await runParts([['room', broken], ['pages', async () => {}], ['session', broken]], print)).toBe(1)
  expect(lines).toEqual([
    expect.stringMatching(/^room failed \d+\.\d+s$/),
    expect.stringMatching(/^pages ok \d+\.\d+s$/),
    expect.stringMatching(/^session failed \d+\.\d+s$/),
    'live walk failed: room, session',
  ])
  lines.length = 0
  expect(await runParts([['pages', async () => {}]], print)).toBe(0)
  expect(lines.at(-1)).toBe('live walk ok')
})

it('the command refuses private links without echoing them on either stream', () => {
  const run = spawnSync(process.execPath, ['scripts/walk_live.ts', 'https://duck.example/saved#PRIVATE'], { encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(run.stdout + run.stderr).toBe('live walk failed: address\n')
})

it('the hourly robot refuses a private link and a missing address too, without echoing them', () => {
  for (const mode of ['--solo', '--robot']) for (const args of [['https://duck.example/saved#PRIVATE'], [''], []]) {
    const run = spawnSync(process.execPath, ['scripts/walk_live.ts', mode, ...args], { encoding: 'utf8' })
    expect([args, run.status, run.stdout + run.stderr]).toEqual([args, 1, 'live walk failed: address\n'])
  }
})

it('checks the backup delete response and never follows a redirect with the key', async () => {
  const saved = { madeUp: true, id: 'a'.repeat(22), deleteKey: 'b'.repeat(22) }
  const site = 'https://duck.example'
  const calls: Request[] = []
  const response = (status: number) => async (url: string, options: RequestInit) => {
    calls.push(new Request(url, options))
    return new Response(null, { status })
  }
  expect(await removeSaved(site, saved, response(204))).toBe(true)
  expect(calls[0]?.method).toBe('DELETE')
  expect(calls[0]?.url).toBe(site + '/api/sessions/' + saved.id)
  expect(calls[0]?.redirect).toBe('error')
  expect(calls[0]?.headers.get('Authorization')).toBe('Bearer ' + saved.deleteKey)
  expect(await removeSaved(site, saved, response(503))).toBe(false)
})

it('says so when everyone should get match files and the site gives made-up ones', async () => {
  const before = ENDS - 1
  const site = (now: unknown, version = 'v9', status = 200, file: unknown = { madeUp: false }) => async (url: RequestInfo | URL) => String(url).endsWith('/solo/now')
    ? Response.json(now) : new Response(JSON.stringify(file), { status, headers: { 'x-season-version': version } })
  const ask = (now: unknown, version?: string, status?: number) => matchesOpen('https://duck.example', before, site(now, version, status))
  await expect(ask({ address: '/solo/v9/' })).resolves.toBeUndefined()
  await expect(ask({ address: null })).rejects.toThrow('made-up')
  await expect(ask({ address: '/solo/v9/', judge: true })).rejects.toThrow()
  await expect(ask({ address: '/solo/v9/' }, 'v8')).rejects.toThrow('file')
  await expect(ask({ address: '/solo/v9/' }, 'v9', 404)).rejects.toThrow('file')
  for (const file of [{ madeUp: true }, {}, null]) await expect(matchesOpen('https://duck.example', before, site({ address: '/solo/v9/' }, 'v9', 200, file))).rejects.toThrow('made-up')
  await expect(matchesOpen('https://duck.example', ENDS, site({ address: null }))).resolves.toBeUndefined()
})
