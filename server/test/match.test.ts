// Match files, with the switch on and off. Every "match" round here is the made-up one under another team name (madeUp: true in the repo).
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { SessionCreated } from '@duck/contracts'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { ENDS } from '../../scripts/ends.ts'
import made from '../rounds/made-up.json' with { type: 'json' }
import worker, { type Env } from '../src/index.ts'
import { DELETE } from '../../scripts/delete_everything.ts'
import { MATCH_ENDS, SOLO_FILES, askSwitch } from '../src/match.ts'
import { ASK_AGAIN, GIVE_UP } from '../src/room.ts'
import { MADE_UP } from '../src/rounds.ts'
import { Phone, SEATS, type Table, arrow, inside, lock, makeRoom, mark, sitDown, startRound, waitThirtySeconds, web } from './help.ts'

const TEAM = 'Paper Lanterns'
const ENTRY = 17.377
const LATER = 7919
/** A file for live rooms, with values that can be found again in anything that was sent. */
const roomsFile = () => {
  const file = JSON.parse(JSON.stringify(made)) as typeof made
  file.madeUp = false
  for (const h of file.habits) { h.team = TEAM; h.later.rounds = LATER }
  for (const s of file.scenes) { s.scene.madeUp = false; s.entryAt = ENTRY }
  return file
}
const put = (name: string, text: string, version = 'v1') => env.DB.batch([
  env.DB.prepare('INSERT INTO match_files VALUES (?, ?, 0, ?)').bind(version, name, text.slice(0, 9)),
  env.DB.prepare('INSERT INTO match_files VALUES (?, ?, 1, ?)').bind(version, name, text.slice(9)),
])
const set = (name: string, value: string) => env.DB.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').bind(name, value).run()
const turn = (mode: 'match' | 'made-up') => set('DATA_MODE', mode)
const soloText = (name: string) => JSON.stringify({ madeUp: true, name })
const address = (name: string, version = 'v1') => `/solo/${version}/${name}.json`

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM match_files'), env.DB.prepare('DELETE FROM match_versions'), env.DB.prepare('DELETE FROM settings'), env.DB.prepare("INSERT INTO match_versions VALUES ('v1', 1)")])
  for (const name of SOLO_FILES) await put(`solo/${name}`, soloText(name))
  await put('rooms', JSON.stringify(roomsFile()))
  await set('MATCH_VERSION', 'v1')
  await turn('match')
})
afterEach(() => { vi.restoreAllMocks() })

/** A room server and a site that break when anybody asks for them. */
const roomsOff = (more: Partial<Env> = {}): Env => ({
  ...env,
  get ASSETS(): Env['ASSETS'] { throw new Error('pages are plain files and never pass here') },
  get ROOMS(): Env['ROOMS'] { throw new Error('the room server is off') },
  ...more,
})
const broken = { prepare() { throw new Error('no database') } } as unknown as D1Database
const visit = (path: string, using = roomsOff(), init?: RequestInit) =>
  worker.fetch(new Request(`https://duck.test${path}`, init) as Request<unknown, IncomingRequestCfProperties>, using)

/** Everything that must be made up while the switch is off. */
async function served(using = roomsOff()): Promise<string[]> {
  const found: string[] = []
  for (const name of SOLO_FILES) if ((await visit(address(name), using)).status === 200) found.push(name)
  if (await (await visit('/solo/now', using)).text() !== '{"address":null}') found.push('the season of the page')
  return found
}

describe('the solo files', () => {
  it('are served with the room server off', async () => {
    expect(SOLO_FILES).toHaveLength(10) // scripts/match_switch.test.ts compares them with the ones the site reads
    for (const name of SOLO_FILES) {
      const reply = await visit(address(name))
      expect([reply.status, await reply.text()]).toEqual([200, soloText(name)])
      expect(reply.headers.get('content-type')).toBe('application/json; charset=utf-8')
      expect(reply.headers.get('cache-control')).toBe('no-store')
      expect(reply.headers.get('x-season-version')).toBe('v1')
    }
  })
  it('a season without clips still works, and only the clips are missing', async () => {
    await env.DB.prepare("DELETE FROM match_files WHERE version = 'v1' AND name = 'solo/season/clips'").run()
    const reply = await visit(address('season/clips'))
    expect([reply.status, await reply.text()]).toEqual([404, ''])
    expect(await served()).toEqual([...SOLO_FILES.filter((name) => name !== 'season/clips'), 'the season of the page'])
  })
  it('nothing else has an address: no list, no rounds of live rooms, no recorded arrows', async () => {
    await put('solo/recorded', '{"arrows":"hidden"}')
    for (const path of ['/solo/', '/solo/v1', '/solo/v1/', '/solo/v1/index.json', '/solo/v1/rooms.json', '/solo/v1/solo/world.json', '/solo/v1/../rooms.json', '/solo/v1/%2e%2e/rooms.json',
      '/solo/v1/recorded.json', '/solo/v1/recorded-answers.json', '/solo/v2/world.json', '/solo/v1/world', '/solo/v1/WORLD.json', "/solo/v1'--/world.json", '/api/solo', '/api/rooms.json', '/api/match']) {
      const reply = await visit(path)
      const text = await reply.text()
      expect(text.includes(TEAM) || text.includes('hidden') || text.includes('"madeUp"'), path).toBe(false)
      if (path.startsWith('/solo/v1/') && !path.includes('..')) expect([reply.status, text], path).toEqual([404, ''])
    }
  })
  it('only GET works, and a broken database says so with an empty body', async () => {
    const post = await visit(address('world'), undefined, { method: 'POST' })
    expect([post.status, post.headers.get('allow'), await post.text()]).toEqual([405, 'GET', ''])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const half = { prepare: (sql: string) => { if (sql.includes('match_files')) throw new Error('D1_ERROR hidden'); return env.DB.prepare(sql) } } as unknown as D1Database
    const reply = await visit(address('world'), roomsOff({ DB: half }))
    expect([reply.status, reply.headers.get('cache-control'), await reply.text()]).toEqual([503, 'no-store', ''])
  })
})

describe('the season a page loads', () => {
  it('is named while the switch is on, and nothing keeps the answer', async () => {
    const reply = await visit('/solo/now')
    expect([reply.status, reply.headers.get('cache-control'), await reply.json()]).toEqual([200, 'no-store', { address: '/solo/v1/' }])
    expect((await visit('/solo/now', undefined, { method: 'POST' })).status).toBe(405)
  })
  it('is the made-up one while an upload has not been checked, and its files do not answer', async () => {
    await env.DB.prepare('INSERT INTO match_versions (version) VALUES (?)').bind('v2').run()
    await put('solo/world', soloText('world'), 'v2')
    expect((await visit(address('world', 'v2'))).status).toBe(404)
    expect((await visit(address('world'))).status).toBe(200)
    await set('MATCH_VERSION', 'v2')
    expect(await (await visit('/solo/now')).json()).toEqual({ address: null })
  })
})

describe('the switch', () => {
  it.each(['made-up', '', 'Match', ' match', 'match ', 'on', 'true', 'matches'])('the setting "%s" means made-up files', async (value) => {
    await set('DATA_MODE', value)
    expect(await served()).toEqual([])
  })
  it('a missing setting, a missing table and a dead database mean made-up files', async () => {
    await env.DB.prepare("DELETE FROM settings WHERE name = 'DATA_MODE'").run()
    expect(await served()).toEqual([])
    expect(await served(roomsOff({ DB: broken }))).toEqual([])
    const noTable = { prepare: () => env.DB.prepare('SELECT value FROM not_there WHERE name = ?') } as unknown as D1Database
    expect(await served(roomsOff({ DB: noTable }))).toEqual([])
  })
  it('on, off and on again, each at the very next request', async () => {
    expect(await served()).toHaveLength(SOLO_FILES.length + 1)
    await turn('made-up')
    expect(await served()).toEqual([])
    await turn('match')
    expect(await served()).toHaveLength(SOLO_FILES.length + 1)
  })
  it('goes off by itself on February 3, 2027 at 6:00 PM in New York', async () => {
    expect(new Date(MATCH_ENDS).toLocaleString('en-US', { timeZone: 'America/New_York' })).toBe('2/3/2027, 6:00:00 PM')
    expect(ENDS).toBe(MATCH_ENDS)
    const clock = vi.spyOn(Date, 'now')
    clock.mockReturnValue(MATCH_ENDS - 1)
    expect((await askSwitch(env.DB)).mode).toBe('on')
    clock.mockReturnValue(MATCH_ENDS)
    expect((await askSwitch(env.DB)).mode).toBe('off')
    expect((await askSwitch(broken)).mode).toBe('off')
    expect(await served()).toEqual([])
  })
})

const teamOf = async (t: Table) => { const view = t.coach.latest(); return view.phase === 'lobby' ? view.habits![0]!.team : 'not the lobby' }
/** What a phone or a visitor hears that comes from a match file. */
const heard = (t: Table, from: number[]) => [t.coach, t.screen, ...t.players].flatMap((p, i) => p.heard.slice(from[i]))
const lengths = (t: Table) => [t.coach, t.screen, ...t.players].map((p) => p.heard.length)
const allClosed = (t: Table) => vi.waitFor(() => { for (const p of [t.coach, t.screen, ...t.players]) expect(p.closed).toBe(4004) }, 5000)

describe('live rooms', () => {
  it('play match rounds when it is on, and made-up ones when it is off, missing or broken', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await teamOf(await sitDown())).toBe(TEAM)
    await turn('made-up')
    expect(await teamOf(await sitDown())).toBe(MADE_UP.habits[0]!.team)
    await turn('match')
    for (const text of ['{', JSON.stringify({ ...roomsFile(), players: ['A Name'] }), JSON.stringify({ ...roomsFile(), scenes: roomsFile().scenes.map((s) => ({ ...s, use: 'solo' })) })]) {
      await env.DB.prepare("DELETE FROM match_files WHERE name = 'rooms'").run()
      await put('rooms', text)
      expect(await teamOf(await sitDown())).toBe(MADE_UP.habits[0]!.team)
    }
  })
  it('the coach\'s goals, the entry time and the later count never leave before the reveal', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const seat of SEATS.slice(0, 4)) await lock(t, seat)
    for (const p of [t.coach, t.screen, ...t.players]) await p.sync()
    const again = await Phone.join(t.room.roomId, { token: t.players[0]!.token })
    const secrets = (phones: Phone[], words: (string | number)[]) => words.filter((w) => phones.some((p) => p.heard.join().includes(String(w))))
    expect(secrets([t.coach, t.screen, ...t.players, again], [ENTRY, LATER, '"later"', '"entryAt"', '"similarId"'])).toEqual([])
    expect(secrets([t.screen, ...t.players, again], ['"goals"', 'clear-with-ability', '"salt"'])).toEqual([])
    // The same search does find them after the reveal, so it can see them.
    await lock(t, 5)
    await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
    await t.screen.sync()
    expect(secrets([t.screen], [ENTRY, LATER, '"goals"'])).toEqual([ENTRY, LATER, '"goals"'])
  })
  it('an upload in the middle of a session changes nothing in that room', async () => {
    const t = await sitDown()
    await env.DB.prepare('DELETE FROM match_files').run()
    await startRound(t)
    expect((await t.players[0]!.now()).phase).toBe('drawing')
    expect(await inside(t, (_room, ctx) => JSON.stringify(ctx.storage.kv.get('rounds')).includes(TEAM))).toBe(true)
  })
  it('off, with the room open: the next message shows nobody anything and closes the room', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const p of [t.coach, t.screen, ...t.players]) await p.sync()
    const before = lengths(t)
    await turn('made-up')
    t.players[0]!.send({ type: 'lock', roundId: 'round-1', draft: arrow(1) })
    await allClosed(t)
    expect(heard(t, before)).toEqual([])
    const back = await Phone.open(t.room.roomId)
    await vi.waitFor(() => expect(back.closed).toBe(4004), 5000)
    expect(back.heard).toEqual([])
  })
  it('off, with the room open and nobody doing anything: the room looks for itself and closes', async () => {
    const t = await sitDown()
    const wait = await runInDurableObject(t.stub, async (_room, ctx) => (await ctx.storage.getAlarm())! - Date.now())
    expect(wait).toBeLessThanOrEqual(30_000)
    await runDurableObjectAlarm(t.stub)
    expect(t.coach.closed).toBe(null)
    await turn('made-up')
    await runDurableObjectAlarm(t.stub)
    await allClosed(t)
  })
  it('the coach still gets her reveal button when the 30 seconds are up', async () => {
    const t = await sitDown()
    await startRound(t)
    await t.coach.sync()
    await waitThirtySeconds(t)
    await runDurableObjectAlarm(t.stub)
    expect((await t.coach.sync()).filter((m) => m.type === 'view')).toHaveLength(1)
  })
  it('on February 3 at 6:00 PM an open room empties itself', async () => {
    const t = await sitDown()
    vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS - 60_000)
    const late = await makeRoom()
    const { expires } = await runInDurableObject(env.ROOMS.getByName(late.roomId), (room) => (room as unknown as { saved: { expires: number } }).saved)
    expect(expires).toBe(MATCH_ENDS)
    vi.mocked(Date.now).mockReturnValue(MATCH_ENDS)
    await runDurableObjectAlarm(t.stub)
    await allClosed(t)
    await runDurableObjectAlarm(env.ROOMS.getByName(late.roomId))
    expect(await runInDurableObject(env.ROOMS.getByName(late.roomId), (_room, ctx) => [...ctx.storage.kv.list()].length)).toBe(0)
  })
  it('after everything is deleted, an old room stays closed also when the switch is on again', async () => {
    const t = await sitDown()
    await env.DB.batch([env.DB.prepare('UPDATE match_versions SET ready = 0'), env.DB.prepare('DELETE FROM match_files')])
    // A new upload is in use by then, and that must not open the old room either.
    await env.DB.prepare("INSERT INTO match_versions VALUES ('v2', 1)").run()
    await set('MATCH_VERSION', 'v2')
    await turn('match')
    expect((await askSwitch(env.DB)).mode).toBe('on')
    t.coach.send({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
    await allClosed(t)
    expect((await save(t)).status).toBe(410)
  })
  it('a match room from the first build, which kept no version, stays closed', async () => {
    const t = await sitDown()
    await inside(t, (room) => { Object.assign((room as unknown as { saved: object }).saved, { match: true }) })
    t.coach.send({ type: 'pick', habitId: MADE_UP.habits[0]!.id })
    await vi.waitFor(() => { for (const p of all(t)) expect(p.closed).toBe(4004) }, 5000)
    expect((await save(t)).status).toBe(410)
  })
  it('a made-up room does not care about the switch, or about a dead database', async () => {
    await turn('made-up')
    const t = await sitDown()
    await turn('match')
    await turn('made-up')
    await fault(t, broken)
    await startRound(t)
    expect((await lock(t, 1)).refused).toBe(null)
  })
})

/** Another database for this one room. The real one stays as it is. */
const fault = (t: Table, db: D1Database) => inside(t, (room) => { Object.assign(room, { env: { ...env, DB: db } }) })
const all = (t: Table) => [t.coach, t.screen, ...t.players]
const allPaused = (t: Table) => vi.waitFor(() => { for (const p of all(t)) expect(p.closed).toBe(4010) }, 5000)
const dial = async (t: Table) => { const p = await Phone.open(t.room.roomId); await vi.waitFor(() => expect(p.closed).not.toBe(null), 5000); return p }

describe('when the switch does not answer', () => {
  it('an open room pauses, shows nobody anything, and goes on where it was', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const p of all(t)) await p.sync()
    const before = lengths(t)
    await fault(t, broken)
    t.players[0]!.send({ type: 'lock', roundId: 'round-1', draft: arrow(1) })
    await allPaused(t)
    expect(heard(t, before)).toEqual([])
    const early = await dial(t)
    expect([early.closed, early.heard]).toEqual([4010, []])
    await fault(t, env.DB)
    const back = await Phone.join(t.room.roomId, { token: t.players[0]!.token })
    expect(back.latest().phase).toBe('drawing')
    expect((await back.ask({ type: 'lock', roundId: 'round-1', draft: arrow(1) })).refused).toBe(null)
  })
  it('a database that hangs counts as no answer', async () => {
    const hangs = { prepare: () => ({ bind: () => ({ first: () => new Promise(() => {}) }) }) } as unknown as D1Database
    expect((await askSwitch(hangs)).mode).toBe('unknown')
  })
  it('a room where nobody does anything pauses too, and asks again within 5 seconds', async () => {
    const t = await sitDown()
    await fault(t, broken)
    await runDurableObjectAlarm(t.stub)
    await allPaused(t)
    const wait = await runInDurableObject(t.stub, async (_room, ctx) => (await ctx.storage.getAlarm())! - Date.now())
    expect(wait).toBeLessThanOrEqual(ASK_AGAIN)
  })
  it('it closes after 2 minutes with no answer, and not before', async () => {
    const t = await sitDown()
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    await fault(t, broken)
    await runDurableObjectAlarm(t.stub)
    await allPaused(t)
    clock.mockReturnValue(start + GIVE_UP - 1)
    expect((await dial(t)).closed).toBe(4010)
    clock.mockReturnValue(start + GIVE_UP)
    expect((await dial(t)).closed).toBe(4004)
    expect(GIVE_UP).toBe(120_000)
  })
  it('an answer in between starts the 2 minutes again', async () => {
    const t = await sitDown()
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    await fault(t, broken)
    await dial(t)
    await fault(t, env.DB)
    await runDurableObjectAlarm(t.stub)
    await fault(t, broken)
    clock.mockReturnValue(start + GIVE_UP)
    expect((await dial(t)).closed).toBe(4010)
  })
  it('off, or the end date, closes a paused room for good', async () => {
    const t = await sitDown()
    await fault(t, broken)
    expect((await dial(t)).closed).toBe(4010)
    await fault(t, env.DB)
    await turn('made-up')
    expect((await dial(t)).closed).toBe(4004)
    await turn('match')
    const late = await sitDown()
    await fault(late, broken)
    vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS)
    expect((await dial(late)).closed).toBe(4004)
  })
  it('new rooms are made up, no match file answers, and a session is not saved yet', async () => {
    expect(await served(roomsOff({ DB: broken }))).toEqual([])
    expect((await visit(address('world'), roomsOff({ DB: broken }))).status).toBe(503)
    const id = 'n'.repeat(22)
    await runInDurableObject(env.ROOMS.getByName(id), async (room) => {
      Object.assign(room, { env: { ...env, DB: broken } })
      await room.create(id)
      expect((room as unknown as { saved: { match?: string } }).saved.match).toBe(undefined)
      expect(JSON.stringify((room as unknown as { rounds: unknown }).rounds)).not.toContain(TEAM)
    })
    const t = await finished()
    await fault(t, broken)
    expect((await save(t)).status).toBe(503)
    await fault(t, env.DB)
    const { id: session } = await (await save(t)).json() as SessionCreated
    expect(await env.DB.prepare('SELECT from_match, match_version FROM sessions WHERE id = ?').bind(session).first()).toEqual({ from_match: 1, match_version: (await env.DB.prepare("SELECT value FROM settings WHERE name = 'MATCH_VERSION'").first<{ value: string }>())!.value })
    const half = { prepare: (sql: string) => { if (sql.includes('settings')) throw new Error('D1_ERROR hidden'); return env.DB.prepare(sql) } } as unknown as D1Database
    const reply = await worker.fetch(new Request(`https://duck.test/api/sessions/${session}`) as Request<unknown, IncomingRequestCfProperties>, { ...env, DB: half })
    expect([reply.status, (await reply.text()).includes(TEAM)]).toEqual([503, false])
  })
})

async function finished(): Promise<Table> {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) await lock(t, seat)
  await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
  await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'gone', leftOpen: true })
  return t
}
const ask = (method: string, path: string, key: string, body?: unknown) =>
  web(path, { method, headers: { authorization: `Bearer ${key}` }, ...(body !== undefined && { body: JSON.stringify(body) }) })
const save = (t: Table) => ask('POST', '/api/sessions', t.room.coachToken, { roomId: t.room.roomId })

describe('saved sessions', () => {
  it('off closes a saved session for everybody, on opens it, and its coach can always delete it', async () => {
    const t = await finished()
    const reply = await ask('POST', '/api/sessions', t.room.coachToken, { roomId: t.room.roomId })
    expect(reply.status).toBe(201)
    const { id, deleteKey } = await reply.json() as SessionCreated
    const path = `/api/sessions/${id}`
    const first = await ask('POST', `${path}/lock`, '', { draft: arrow(3, { leaveAt: 4 }) })
    const { visitorToken } = await first.json() as { visitorToken: string }
    expect(await (await web(path)).text()).toContain(TEAM)

    await turn('made-up')
    for (const closed of [await web(path), await ask('GET', path, visitorToken), await ask('POST', `${path}/lock`, '', { draft: arrow(3, { leaveAt: 4 }) })]) {
      const text = await closed.text()
      expect(closed.status).toBe(404)
      expect(closed.headers.get('cache-control')).toBe('no-store')
      for (const secret of [TEAM, String(LATER), String(ENTRY), String(mark(1)), 'pond-room']) expect(text).not.toContain(secret)
    }
    await turn('match')
    expect((await ask('GET', path, visitorToken)).status).toBe(200)
    await turn('made-up')
    expect((await ask('DELETE', path, deleteKey)).status).toBe(204)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM session_rounds WHERE session = ?').bind(id).first()).toEqual({ n: 0 })
  })
  it('off stops a finished match room from being saved', async () => {
    const t = await finished()
    await turn('made-up')
    const reply = await ask('POST', '/api/sessions', t.room.coachToken, { roomId: t.room.roomId })
    expect(reply.status).toBe(410)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM sessions WHERE room = ?').bind(t.room.roomId).first()).toEqual({ n: 0 })
  })
  it('a made-up session stays open with the switch off', async () => {
    await turn('made-up')
    const t = await finished()
    const { id } = await (await ask('POST', '/api/sessions', t.room.coachToken, { roomId: t.room.roomId })).json() as SessionCreated
    expect((await web(`/api/sessions/${id}`)).status).toBe(200)
  })
})

/** The real command, statement by statement. */
const wipe = async () => { for (const sql of DELETE.split('\n')) await env.DB.prepare(sql).run() }
/** After a delete, somebody uploads again and turns the switch on. Nothing old may come back then. */
const nextUpload = async () => {
  await env.DB.prepare("INSERT INTO match_versions VALUES ('v2', 1)").run()
  await put('rooms', JSON.stringify(roomsFile()), 'v2')
  await set('MATCH_VERSION', 'v2')
  await turn('match')
  expect((await askSwitch(env.DB)).mode).toBe('on')
}
const leftOf = async (t: Table) => (await env.DB.prepare('SELECT count(*) AS n FROM sessions WHERE room = ?').bind(t.room.roomId).first<{ n: number }>())!.n
/** The real database, with something done just before or just after the room writes. */
const around = (when: 'before' | 'after', what: () => Promise<void>) => ({
  prepare: (sql: string) => env.DB.prepare(sql),
  batch: async (list: D1PreparedStatement[]) => {
    if (when === 'before') await what()
    const done = await env.DB.batch(list)
    if (when === 'after') await what()
    return done
  },
}) as unknown as D1Database

describe('delete-everything while something else is running', () => {
  for (const when of ['before', 'after'] as const) it(`a save that began first never brings the session back, when the delete is done ${when} it`, async () => {
    const t = await finished()
    await fault(t, around(when, wipe))
    const reply = await save(t)
    expect(reply.status).toBe(when === 'before' ? 410 : 201)
    expect(await leftOf(t)).toBe(0)
    await fault(t, env.DB)
    await nextUpload()
    expect((await save(t)).status).toBe(410)
    expect(await leftOf(t)).toBe(0)
    if (when === 'after') expect((await web(`/api/sessions/${(await reply.json() as SessionCreated).id}`)).status).toBe(404)
  })
  it('a save between any two lines of the delete leaves nothing', async () => {
    const lines = DELETE.split('\n')
    const t = await finished()
    for (let cut = 0; cut <= lines.length; cut++) {
      await env.DB.batch([env.DB.prepare('DELETE FROM sessions'), env.DB.prepare('UPDATE match_versions SET ready = 1')])
      await turn('match')
      await fault(t, around('before', async () => { for (const sql of lines.slice(0, cut)) await env.DB.prepare(sql).run() }))
      await save(t)
      for (const sql of lines.slice(cut)) await env.DB.prepare(sql).run()
      expect(await leftOf(t), `after line ${cut}`).toBe(0)
    }
  })
  it('also when a new upload is already in use before the save is written', async () => {
    const t = await finished()
    await fault(t, around('before', async () => { await wipe(); await nextUpload() }))
    expect((await save(t)).status).toBe(410)
    expect(await leftOf(t)).toBe(0)
  })
  it('the delete keeps made-up sessions, and one that is being saved', async () => {
    await turn('made-up')
    const t = await finished()
    await fault(t, around('before', wipe))
    expect((await save(t)).status).toBe(201)
    await wipe()
    expect(await leftOf(t)).toBe(1)
  })
  it('an open match room closes and stays closed after the next upload', async () => {
    const t = await sitDown()
    await startRound(t)
    for (const p of all(t)) await p.sync()
    const before = lengths(t)
    await wipe()
    await nextUpload()
    t.players[0]!.send({ type: 'lock', roundId: 'round-1', draft: arrow(1) })
    await allClosed(t)
    expect(heard(t, before)).toEqual([])
    expect((await dial(t)).closed).toBe(4004)
  })
  for (const when of ['before', 'after'] as const) it(`a room that is being opened gets no deleted rounds, when the delete is done ${when} it reads them`, async () => {
    const id = (when === 'before' ? 'b' : 'c').repeat(22)
    const db = { prepare: (sql: string) => !sql.includes('match_files') ? env.DB.prepare(sql) : { bind: (...with_: unknown[]) => ({ all: async () => {
      if (when === 'before') await wipe()
      const found = await env.DB.prepare(sql).bind(...with_).all()
      if (when === 'after') await wipe()
      return found
    } }) } } as unknown as D1Database
    const stub = env.ROOMS.getByName(id)
    await runInDurableObject(stub, async (room) => { Object.assign(room, { env: { ...env, DB: db } }); await room.create(id); Object.assign(room, { env }) })
    await nextUpload()
    if (when === 'before') return expect(await runInDurableObject(stub, (room) => JSON.stringify((room as unknown as { rounds: unknown }).rounds))).not.toContain(TEAM)
    const p = await Phone.open(id)
    await vi.waitFor(() => expect(p.closed).toBe(4004), 5000)
    expect(p.heard).toEqual([])
  })
})
