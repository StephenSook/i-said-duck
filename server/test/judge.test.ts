// Who may see match files: people with the judge link, and whoever they let into a room, who gets only its floors. Every "match" round here is a made-up one.
import { env } from 'cloudflare:workers'
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { createHash } from 'node:crypto'
import type { RoomCreated } from '@duck/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import made from '../../content/made-up/room-rounds.json' with { type: 'json' }
import worker, { type Env } from '../src/index.ts'
import { MATCH_ENDS, SOLO_FILES } from '../src/match.ts'
import { Phone, lock, startRound, waitThirtySeconds, type Table } from './help.ts'

const CODE = 'abcdefghijklmnopqrstu_'
const OTHER = 'ABCDEFGHIJKLMNOPQRSTU_'
const TEAM = 'Paper Lanterns'
const hash = (code: string) => createHash('sha256').update(code).digest('hex')
const set = (name: string, value: string) => env.DB.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').bind(name, value).run()
const put = (name: string, text: string) => env.DB.prepare("INSERT INTO match_files VALUES ('v1', ?, 0, ?)").bind(name, text).run()
const soloText = (name: string) => JSON.stringify(name === 'maps' ? { madeUp: false, note: 'hidden-note', maps: [{ name: 'Orchard' }], examples: [{ habits: 'hidden-example' }] }
  : name === 'places' ? { madeUp: false, places: { 'hidden-scene': [] } } : name === 'world' ? { madeUp: false, name: 'Pond' } : { madeUp: false, secret: 'hidden-' + name })

beforeEach(async () => {
  vi.setSystemTime(MATCH_ENDS - 20 * 24 * 60 * 60 * 1000) // a day on which match files may be on
  await env.DB.batch(['DELETE FROM match_files', 'DELETE FROM match_versions', 'DELETE FROM settings', 'DELETE FROM sessions', "INSERT INTO match_versions VALUES ('v1', 1)"].map((sql) => env.DB.prepare(sql)))
  for (const name of SOLO_FILES) await put(`solo/${name}`, soloText(name))
  const rooms = JSON.parse(JSON.stringify(made)) as typeof made
  rooms.madeUp = false
  for (const h of rooms.habits) h.team = TEAM
  for (const s of rooms.scenes) s.scene.madeUp = false
  await put('rooms', JSON.stringify(rooms))
  await set('MATCH_VERSION', 'v1')
  await set('DATA_MODE', 'judges')
  await set('JUDGE_LINK', hash(CODE))
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

const visit = (path: string, cookie = '', init: RequestInit = {}, using: Env = env) =>
  worker.fetch(new Request(`https://duck.test${path}`, { ...init, redirect: 'manual', headers: { ...(cookie && { cookie }), ...init.headers } }) as Request<unknown, IncomingRequestCfProperties>, using)
const pass = (code = CODE) => `__Host-judge=${code}`
const season = async (path = '/solo/now', cookie = '') => (await (await visit(path, cookie)).json() as { address: string | null }).address
/** What the page does with the code behind the # of the judge link. */
const enter = (code: string, init: RequestInit = {}, using?: Env) => visit('/solo/judge', '', { method: 'POST', body: code, headers: { origin: 'https://duck.test' }, ...init }, using)
/** Every way to a match file that somebody without the link could try. */
async function seen(cookie = ''): Promise<string[]> {
  const found: string[] = []
  if (await season('/solo/now', cookie)) found.push('now')
  for (const name of SOLO_FILES) if ((await visit(`/solo/v1/${name}.json`, cookie)).status !== 404) found.push(name)
  const room = await (await visit('/api/rooms', cookie, { method: 'POST' })).json() as RoomCreated
  const coach = await Phone.join(room.roomId, { token: room.coachToken })
  if (coach.heard.join().includes(TEAM)) found.push('room')
  return found
}

describe('without the link', () => {
  it.each([
    ['nothing', ''], ['another code', pass(OTHER)], ['a code that is too short', pass('abc')], ['the fingerprint', pass(hash(CODE).slice(0, 22))],
    ['the right code under another name', `judge=${CODE}`], ['a longer code', pass(CODE + 'x')], ['an empty code', pass('')],
  ])('%s opens no match file and no match room', async (_, cookie) => {
    expect(await seen(cookie)).toEqual([])
  })
  it('the answers are the same as when the switch is off', async () => {
    const all = async () => Promise.all(['/solo/now', ...SOLO_FILES.map((n) => `/solo/v1/${n}.json`), '/solo/v9/world.json'].map(async (path) => {
      const reply = await visit(path)
      return [path, reply.status, await reply.text(), JSON.stringify([...reply.headers])]
    }))
    const locked = await all()
    await set('DATA_MODE', 'made-up')
    expect(await all()).toEqual(locked)
  })
  it('a missing or broken lock lets nobody in, not even with the right code', async () => {
    for (const value of [null, '', CODE, 'everyone', 'match', hash(CODE).toUpperCase(), hash(CODE).slice(1)]) {
      if (value === null) await env.DB.prepare("DELETE FROM settings WHERE name = 'JUDGE_LINK'").run()
      else await set('JUDGE_LINK', value)
      expect([value, await seen(pass())]).toEqual([value, []])
    }
  })
})

describe('the link', () => {
  it('sets a cookie that scripts cannot read, and then everything opens', async () => {
    const reply = await enter(CODE)
    expect([reply.status, reply.headers.get('location'), reply.headers.get('cache-control'), reply.headers.get('referrer-policy'), await reply.text()]).toEqual([204, null, 'no-store', 'no-referrer', ''])
    const cookie = reply.headers.get('set-cookie')!
    expect(cookie).toMatch(/^__Host-judge=[\w-]{22}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/)
    expect(Number(/Max-Age=(\d+)/.exec(cookie)![1]) * 1000).toBeLessThanOrEqual(MATCH_ENDS - Date.now() + 1000)
    expect(await seen('theme=dark; ' + cookie.split(';')[0]! + '; other=1')).toEqual(['now', ...SOLO_FILES, 'room'])
  })
  it('that is wrong, or that comes while the switch is off, is refused and sets nothing', async () => {
    const refused = async (code: string, init?: RequestInit) => { const reply = await enter(code, init); return [reply.status, reply.headers.get('set-cookie'), await reply.text()] }
    const no = [403, null, '']
    for (const code of [OTHER, '', 'x', CODE + 'x', ' ' + CODE, CODE + '\n', JSON.stringify(CODE), 'x'.repeat(100_000)]) expect(await refused(code)).toEqual(no)
    for (const headers of [{}, { origin: '' }, { origin: 'null' }, { origin: 'http://duck.test' }, { origin: 'https://elsewhere.test' }] as HeadersInit[]) expect(await refused(CODE, { headers })).toEqual(no)
    await set('DATA_MODE', 'made-up')
    expect(await refused(CODE)).toEqual(no)
    vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS)
    await set('DATA_MODE', 'judges')
    expect(await refused(CODE)).toEqual(no)
  })
  it('may come in pieces, but never with more behind it, and a body that breaks is refused', async () => {
    const parts = (...texts: string[]) => new ReadableStream({ start(c) { for (const t of texts) c.enqueue(new TextEncoder().encode(t)); c.close() } })
    const send = async (body: ReadableStream) => (await enter('', { body, duplex: 'half' } as RequestInit)).status
    expect(await send(parts(...CODE))).toBe(204)
    expect(await send(parts(CODE, 'x'))).toBe(403)
    expect(await send(parts(CODE.slice(0, 10)))).toBe(403)
    expect(await send(new ReadableStream({ pull(c) { c.error(new Error('gone')) } }))).toBe(403)
  })
  it('never works as an address, because servers write addresses down', async () => {
    for (const path of ['/solo/judge/' + CODE, '/solo/judge?' + CODE, '/solo/judge?code=' + CODE]) {
      const reply = await visit(path)
      expect([reply.status >= 400, reply.headers.get('set-cookie'), reply.headers.get('location')]).toEqual([true, null, null])
    }
  })
  it('opens only for the exact word judges', async () => {
    for (const word of ['Judges', 'JUDGES', 'judges ', 'judge', 'judges2']) {
      await set('DATA_MODE', word)
      expect([word, await seen(pass()), (await enter(CODE)).status]).toEqual([word, [], 403])
    }
  })
  it('stops working for everybody when a new one is made', async () => {
    expect(await season('/solo/now', pass())).toBe('/solo/v1/')
    await set('JUDGE_LINK', hash(OTHER))
    expect(await seen(pass())).toEqual([])
    expect(await season('/solo/now', pass(OTHER))).toBe('/solo/v1/')
  })
  it('can be left again', async () => {
    const reply = await visit('/solo/judge/leave', pass())
    expect([reply.status, reply.headers.get('location'), reply.headers.get('set-cookie')]).toEqual([303, '/', '__Host-judge=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'])
  })
  it('the switch still wins over the link', async () => {
    await set('DATA_MODE', 'made-up')
    expect(await seen(pass())).toEqual([])
  })
  it('is not needed when the switch says match, for everybody', async () => {
    await set('DATA_MODE', 'match')
    expect(await seen()).toEqual(['now', ...SOLO_FILES, 'room'])
  })
  it('only a page that needed it is told that it came in with it', async () => {
    const now = async (cookie = '') => (await visit('/solo/now', cookie)).json()
    expect([await now(pass()), await now(), await now(pass(OTHER))]).toEqual([{ address: '/solo/v1/', judge: true }, { address: null }, { address: null }])
    await set('DATA_MODE', 'match')
    expect([await now(pass()), await now()]).toEqual([{ address: '/solo/v1/' }, { address: '/solo/v1/' }])
  })
  it('still opens a made-up room when the page asks for one', async () => {
    const room = await (await visit('/api/rooms?made-up', pass(), { method: 'POST' })).json() as RoomCreated
    const coach = await Phone.join(room.roomId, { token: room.coachToken })
    expect(coach.heard.join()).not.toContain(TEAM)
    expect(await season(`/solo/now?room=${room.roomId}`)).toBe(null)
  })
  it('works until the last moment of judging, and not after it', async () => {
    for (const [at, address] of [[MATCH_ENDS - 1, '/solo/v1/'], [MATCH_ENDS, null], [MATCH_ENDS + 1, null]] as const) {
      vi.setSystemTime(at)
      expect([at, await season('/solo/now', pass())]).toEqual([at, address])
    }
  })
})

describe('somebody who was let into a match room', () => {
  const open = async (cookie = pass()) => await (await visit('/api/rooms', cookie, { method: 'POST' })).json() as RoomCreated
  it('gets the floors, and nothing else of the season', async () => {
    const { roomId } = await open()
    const address = await season(`/solo/now?room=${roomId}`)
    expect(address).toBe(`/solo/room-${roomId}/`)
    const files: Record<string, unknown> = {}
    for (const name of SOLO_FILES) {
      const reply = await visit(`${address}${name}.json`)
      if (reply.status === 200) {
        expect([reply.headers.get('x-season-version'), reply.headers.get('cache-control'), reply.headers.get('content-type')]).toEqual([`room-${roomId}`, 'no-store', 'application/json; charset=utf-8'])
        files[name] = await reply.json()
      } else expect([reply.status, await reply.text()]).toEqual([404, ''])
    }
    expect(files).toEqual({ world: { madeUp: false, name: 'Pond' }, maps: { madeUp: false, maps: [{ name: 'Orchard' }] }, places: { madeUp: false, places: {} } })
  })
  it('gets nothing from a made-up room, a room that is not there, a closed room or a switch that is off', async () => {
    const nothing = async (roomId: string) => [await season(`/solo/now?room=${roomId}`), (await visit(`/solo/room-${roomId}/world.json`)).status]
    expect(await nothing((await open('')).roomId)).toEqual([null, 404])
    expect(await nothing(OTHER)).toEqual([null, 404])
    for (const odd of ['', 'x', OTHER + 'x', '../v1', '%2e%2e']) expect(await season(`/solo/now?room=${odd}`)).toBe(null)
    const { roomId } = await open()
    expect(await nothing(roomId)).toEqual([`/solo/room-${roomId}/`, 200])
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000)
    expect(await nothing(roomId)).toEqual([null, 404])
    vi.restoreAllMocks()
    await set('DATA_MODE', 'made-up')
    expect(await nothing(roomId)).toEqual([null, 404])
  })
  it('is shut out when the judge link changes, and stays out when the switch is turned off and on', async () => {
    const { roomId, coachToken } = await open()
    const coach = await Phone.join(roomId, { token: coachToken })
    expect(coach.heard.join()).toContain(TEAM)
    await set('JUDGE_LINK', hash(OTHER))
    const shut = async () => {
      expect([await season(`/solo/now?room=${roomId}`), (await visit(`/solo/room-${roomId}/world.json`)).status]).toEqual([null, 404])
      const again = await Phone.join(roomId, { token: coachToken }).catch(() => null)
      expect(again?.heard.join() ?? '').not.toContain(TEAM)
    }
    await shut()
    await set('DATA_MODE', 'made-up')
    await set('DATA_MODE', 'judges')
    await shut()
    // The same key again, or everybody: then it is open again.
    await set('JUDGE_LINK', hash(CODE))
    expect(await season(`/solo/now?room=${roomId}`)).toBe(`/solo/room-${roomId}/`)
    await set('JUDGE_LINK', hash(OTHER))
    await set('DATA_MODE', 'match')
    expect(await season(`/solo/now?room=${roomId}`)).toBe(`/solo/room-${roomId}/`)
  })
  it('that a stranger opened for everyone closes when only judges may come in, and a judge\'s own room stays', async () => {
    await set('DATA_MODE', 'match')
    const [stranger, wrong, judge] = [await open(''), await open(pass(OTHER)), await open()]
    for (const { roomId } of [stranger, wrong, judge]) expect(await season(`/solo/now?room=${roomId}`)).toBe(`/solo/room-${roomId}/`)
    await set('DATA_MODE', 'judges')
    expect(await season(`/solo/now?room=${stranger.roomId}`)).toBe(null)
    expect(await season(`/solo/now?room=${wrong.roomId}`)).toBe(null)
    expect(await season(`/solo/now?room=${judge.roomId}`)).toBe(`/solo/room-${judge.roomId}/`)
  })
  it('a room id does not open the page season, and a room page cannot ask with the judge cookie for more', async () => {
    const { roomId } = await open()
    expect((await visit(`/solo/v1/world.json?room=${roomId}`)).status).toBe(404)
    expect((await visit(`/solo/room-${roomId}/habits.json`, pass())).status).toBe(404)
  })
})

describe('somebody with a saved match session', () => {
  const ID = 'saved_saved_saved_save'
  const save = (match: number, version: string | null = null, key: string | null = hash(CODE)) => env.DB.prepare("INSERT INTO sessions (id, room, delete_key, round, card, line, saved_at, from_match, match_version, match_key) VALUES (?, 'room', 'key', '{}', '{}', '', '2030-01-01', ?, ?, ?)").bind(ID, match, version, key).run()
  it('gets the floors while the switch is on, and only for a session from a match room', async () => {
    expect(await season(`/solo/now?saved=${ID}`)).toBe(null)
    await save(1)
    expect(await season(`/solo/now?saved=${ID}`)).toBe(`/solo/saved-${ID}/`)
    expect(await (await visit(`/solo/saved-${ID}/places.json`)).json()).toEqual({ madeUp: false, places: {} })
    expect((await visit(`/solo/saved-${ID}/habits.json`)).status).toBe(404)
    await set('DATA_MODE', 'made-up')
    expect([await season(`/solo/now?saved=${ID}`), (await visit(`/solo/saved-${ID}/world.json`)).status]).toEqual([null, 404])
    await set('DATA_MODE', 'judges')
    await env.DB.prepare('DELETE FROM sessions').run()
    await save(0)
    expect([await season(`/solo/now?saved=${ID}`), (await visit(`/solo/saved-${ID}/world.json`)).status]).toEqual([null, 404])
  })
  it('is shut out when the judge link changes, and a session from before the lock kept keys opens only for everyone', async () => {
    const open = async () => [await season(`/solo/now?saved=${ID}`), (await visit(`/solo/saved-${ID}/world.json`)).status, (await visit(`/api/sessions/${ID}`)).status]
    await save(1)
    expect(await open()).toEqual([`/solo/saved-${ID}/`, 200, 200])
    await set('JUDGE_LINK', hash(OTHER))
    expect(await open()).toEqual([null, 404, 404])
    expect((await visit(`/api/sessions/${ID}/lock`, '', { method: 'POST', body: '{}' })).status).toBe(404)
    await set('DATA_MODE', 'match')
    expect(await open()).toEqual([`/solo/saved-${ID}/`, 200, 200])
    await env.DB.batch([env.DB.prepare('DELETE FROM sessions'), env.DB.prepare("UPDATE settings SET value = 'judges' WHERE name = 'DATA_MODE'")])
    await save(1, null, null)
    expect(await open()).toEqual([null, 404, 404])
    // A lock without a key in use lets nobody in, also not a session without one.
    await env.DB.prepare("DELETE FROM settings WHERE name = 'JUDGE_LINK'").run()
    expect(await open()).toEqual([null, 404, 404])
    await set('DATA_MODE', 'match')
    expect(await open()).toEqual([`/solo/saved-${ID}/`, 200, 200])
  })
})

describe('people who are already in a match room when the judge link changes', () => {
  /** A whole table in a room that was opened with the judge link. */
  const table = async () => {
    const room = await (await visit('/api/rooms', pass(), { method: 'POST' })).json() as RoomCreated
    const [coach, screen, ...players] = await Promise.all([{ token: room.coachToken }, { seatCode: room.screenCode }, ...room.seatCodes.map((seatCode) => ({ seatCode }))].map((key) => Phone.join(room.roomId, key)))
    return { room, stub: env.ROOMS.getByName(room.roomId), coach: coach!, screen: screen!, players } satisfies Table
  }
  const all = (t: Table) => [t.coach, t.screen, ...t.players]
  const shut = (t: Table) => vi.waitFor(() => { for (const p of all(t)) expect(p.closed).toBe(4004) }, 5000)
  it('are all sent away at the next message, and the coach cannot come back', async () => {
    const t = await table()
    expect(t.coach.heard.join()).toContain(TEAM)
    await set('JUDGE_LINK', hash(OTHER))
    for (const p of all(t)) p.heard.length = 0
    t.coach.raw('{')
    await shut(t)
    expect(all(t).flatMap((p) => p.heard)).toEqual([])
    const back = await Phone.open(t.room.roomId)
    await vi.waitFor(() => expect(back.closed).toBe(4004), 5000)
    expect(back.heard).toEqual([])
  })
  it('are all sent away when nobody does anything, because the room looks for itself', async () => {
    const t = await table()
    await runDurableObjectAlarm(t.stub)
    expect(t.coach.closed).toBe(null)
    await set('JUDGE_LINK', hash(OTHER))
    await runDurableObjectAlarm(t.stub)
    await shut(t)
  })
  it('a room from before this rule has no key, and is shut under judges', async () => {
    const t = await table()
    await runInDurableObject(t.stub, (room) => { delete (room as unknown as { saved: { key?: string } }).saved.key })
    t.coach.raw('{')
    await shut(t)
  })
  it('the session that such a room saves is shut with it, also after made-up and judges again', async () => {
    const t = await table()
    await startRound(t)
    for (const seat of [2, 3, 4, 5] as const) await lock(t, seat)
    await waitThirtySeconds(t)
    await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
    await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone', leftOpen: true })
    const saving = () => visit('/api/sessions', '', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) })
    const { id } = await (await saving()).json() as { id: string }
    expect((await visit(`/api/sessions/${id}`)).status).toBe(200)
    await set('JUDGE_LINK', hash(OTHER))
    for (const word of ['judges', 'made-up', 'judges']) {
      await set('DATA_MODE', word)
      expect([word, (await visit(`/api/sessions/${id}`)).status, (await saving()).status]).toEqual([word, 404, 410])
    }
  })
})

it('an open room and a saved session keep the maps they were played on after a new upload', async () => {
  const { roomId } = await (await visit('/api/rooms', pass(), { method: 'POST' })).json() as RoomCreated
  const save = (id: string, version: string | null) => env.DB.prepare("INSERT INTO sessions (id, room, delete_key, round, card, line, saved_at, from_match, match_version, match_key) VALUES (?, ?, 'key', '{}', '{}', '', '2030-01-01', 1, ?, ?)").bind(id, id, version, hash(CODE)).run()
  await save('n'.repeat(22), 'v1')
  await save('o'.repeat(22), null)
  await env.DB.prepare("INSERT INTO match_versions VALUES ('v2', 1)").run()
  await env.DB.prepare("INSERT INTO match_files SELECT 'v2', name, n, replace(body, 'Pond', 'Lake') FROM match_files WHERE version = 'v1'").run()
  await set('MATCH_VERSION', 'v2')
  const world = async (folder: string) => (await (await visit(`/solo/${folder}/world.json`)).json() as { name: string }).name
  expect(await world('room-' + roomId)).toBe('Pond')
  expect(await world('saved-' + 'n'.repeat(22))).toBe('Pond')
  // One from before the site kept that. The upload in use is the best guess.
  expect(await world('saved-' + 'o'.repeat(22))).toBe('Lake')
})

it('a dead database lets nobody in and never says why', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const using = { ...env, DB: { prepare() { throw new Error('no database') } } as unknown as D1Database }
  expect(await (await visit('/solo/now', pass(), {}, using)).json()).toEqual({ address: null })
  expect(await (await visit(`/solo/now?saved=${CODE}`, pass(), {}, using)).json()).toEqual({ address: null })
  const reply = await enter(CODE, {}, using)
  expect([reply.status, reply.headers.get('set-cookie')]).toEqual([503, null]) // the page says to try again, not that the link is dead
})
