import { runDurableObjectAlarm } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { SessionClosed, SessionCreated, SessionOpened } from '@duck/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index.ts'
import { MADE_UP } from '../src/rounds.ts'
import { MAX_VISITORS } from '../src/sessions.ts'
import { Phone, SEATS, type Table, arrow, inside, lock, makeRoom, mark, sitDown, startRound, web } from './help.ts'

const CARD = { who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone' }
// The made-up habit is dead, so a job left open still ends with the skip line.
const LINE = 'Still open: nobody has this job. We rarely saw it set from this spot: 2 of 21 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.'
const ask = (method: string, path: string, key?: string, body?: unknown) =>
  web(path, { method, headers: key ? { authorization: `Bearer ${key}` } : {}, ...(body !== undefined && { body: JSON.stringify(body) }) })
const at = (id: string) => `/api/sessions/${id}`
const save = (t: Table, key = t.room.coachToken) => ask('POST', '/api/sessions', key, { roomId: t.room.roomId })
const mine = arrow(3, { leaveAt: 4 })
afterEach(() => { vi.restoreAllMocks() })

async function finished(): Promise<Table> {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) await lock(t, seat)
  await t.players[0]!.ask({ type: 'reason', roundId: 'round-1', reason: { word: 'clear', basis: 'took-it-this-way' } })
  await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
  await t.coach.ask({ type: 'finish', roundId: 'round-1', ...CARD, leftOpen: true })
  return t
}
async function savedOne() {
  const t = await finished()
  const reply = await save(t)
  expect(reply.status).toBe(201)
  return { t, made: await reply.json() as SessionCreated }
}
const rowsLeft = async (id: string) => {
  const count = async (table: string, column: string) => (await env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`).bind(id).first<{ n: number }>())!.n
  return [await count('sessions', 'id'), await count('session_rounds', 'session'), await count('session_visitors', 'session'), await count('deleting', 'id')]
}

/** Everything in a first reply that a visitor should not have yet. */
function leaks(text: string, t: Table, made: SessionCreated): string[] {
  const found: string[] = []
  for (const seat of SEATS) if (text.includes(String(mark(seat)))) found.push(`arrow of seat ${seat}`)
  for (const field of ['answers', 'reading', 'goals', 'salt', 'reasons', 'seats', 'coachReading', 'feel', 'feelCount', 'entryAt', 'habit', 'later', 'card', 'line', 'kind', 'rounds":[', 'visitorToken', 'deleteKey']) {
    if (text.includes(field.includes('"') ? `"${field}` : `"${field}"`)) found.push(field)
  }
  if (text.includes(LINE)) found.push('the final line')
  for (const key of [t.room.roomId, t.room.coachToken, made.deleteKey]) if (text.includes(key)) found.push('a key')
  return found
}

describe('before a visitor locks', () => {
  it('a planted leak is caught first', async () => {
    const { t, made } = await savedOne()
    await env.DB.prepare('UPDATE sessions SET round = (SELECT shown FROM session_rounds WHERE session = ?1) WHERE id = ?1').bind(made.id).run()
    const found = leaks(await (await web(at(made.id))).text(), t, made)
    expect(found).toEqual(expect.arrayContaining(['arrow of seat 1', 'arrow of seat 5', 'answers', 'reading', 'goals', 'later']))
  })
  it('the reply holds the round and nothing else', async () => {
    const { t, made } = await savedOne()
    const tries = await Promise.all([
      web(at(made.id)), ask('GET', at(made.id), made.deleteKey), ask('GET', at(made.id), t.room.coachToken), ask('GET', at(made.id), 'a'.repeat(22)),
    ])
    for (const reply of tries) {
      expect(reply.status).toBe(200)
      expect(reply.headers.get('x-robots-tag')).toBe('noindex, nofollow')
      expect(reply.headers.get('cache-control')).toBe('no-store')
      const text = await reply.text()
      expect(leaks(text, t, made)).toEqual([])
      const closed = JSON.parse(text) as SessionClosed
      expect(Object.keys(closed).sort()).toEqual(['id', 'round'])
      expect(Object.keys(closed.round).sort()).toEqual(['id', 'notes', 'roundEndsAt', 'scene', 'sealHash', 'sealedAt', 'wording'])
    }
  })
  it('a refused drawing opens nothing', async () => {
    const { t, made } = await savedOne()
    const start = mine.path[0]!
    const bad = [
      {}, { draft: { ...mine, path: [] } }, { draft: { ...mine, path: [start] } }, { draft: { ...mine, seat: 3 } }, { draft: mine, isCoach: true },
      { draft: { ...mine, path: [{ x: start.x + 40, y: start.y + 40 }, { x: start.x + 44, y: start.y + 40 }] } },
      { draft: { path: [start], leaveAt: 0, stamp: null, endLevel: 5, hold: true } }, { draft: { ...mine, strokeMs: Array(600).fill('x'.repeat(200)) } },
    ]
    for (const body of bad) {
      const reply = await ask('POST', `${at(made.id)}/lock`, undefined, body)
      expect([400, 422]).toContain(reply.status)
      expect(leaks(await reply.text(), t, made)).toEqual([])
    }
    expect(await rowsLeft(made.id)).toEqual([1, 1, 0, 0])
  })
})

it('after locking, a visitor gets what the room kept, and again with their key', async () => {
  const { t, made } = await savedOne()
  const shown = await inside(t, (room) => room.saved.state.shown)
  const reply = await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })
  const opened = await reply.json() as SessionOpened
  expect(reply.status).toBe(200)
  expect(opened.mine).toEqual(mine)
  expect(opened.session).toMatchObject({ id: made.id, line: LINE, card: CARD })
  expect(opened.session.rounds).toEqual(JSON.parse(JSON.stringify(shown)))
  expect(opened.session.rounds[0]!.answers).toHaveLength(5)
  expect(await (await ask('GET', at(made.id), opened.visitorToken)).json()).toEqual(opened)
  const other = await savedOne()
  expect(leaks(await (await ask('GET', at(other.made.id), opened.visitorToken)).text(), other.t, other.made)).toEqual([])
})

it('a session keeps every round, and shows the last words first', async () => {
  const t = await sitDown()
  await startRound(t)
  for (const seat of SEATS) await lock(t, seat)
  await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
  await t.coach.ask({ type: 'next', roundId: 'round-1' })
  await t.coach.ask({ type: 'seal', roundId: 'round-2', wording: 'Seat 1 clears the low road.', goals: [{ who: 'any', how: 'ignore', grade: 'fine' }] })
  const similar = MADE_UP.scenes.findIndex((s) => s.scene.id === MADE_UP.scenes[0]!.similarId)
  for (const seat of SEATS) await lock(t, seat, {}, 'round-2', similar)
  await t.coach.ask({ type: 'reveal', roundId: 'round-2' })
  await t.coach.ask({ type: 'finish', roundId: 'round-2', ...CARD, leftOpen: true })
  const made = await (await save(t)).json() as SessionCreated
  expect((await (await web(at(made.id))).json() as SessionClosed).round.wording).toBe('Seat 1 clears the low road.')
  const opened = await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: arrow(2, {}, similar) })).json() as SessionOpened
  expect(opened.session.rounds.map((r) => r.id)).toEqual(['round-1', 'round-2'])
})

describe('saving', () => {
  it('needs the coach key and a finished room', async () => {
    const t = await sitDown()
    await startRound(t)
    expect((await save(t)).status).toBe(409)
    const done = await finished()
    for (const key of [...done.players.map((p) => p.token), done.screen.token, done.room.screenCode, 'a'.repeat(22), undefined]) {
      expect((await ask('POST', '/api/sessions', key, { roomId: done.room.roomId })).status).toBe(403)
    }
    expect((await ask('POST', '/api/sessions', done.room.coachToken, { roomId: (await makeRoom()).roomId })).status).toBe(403)
    expect((await ask('POST', '/api/sessions', done.room.coachToken, { roomId: 'b'.repeat(22) })).status).toBe(404)
  })
  it('nobody can send in arrows as a finished session', async () => {
    const t = await finished()
    const shown = await inside(t, (room) => room.saved.state.shown)
    for (const more of [{ rounds: shown }, { answers: shown[0]!.answers }, { session: { rounds: shown } }, { line: 'mine' }]) {
      const reply = await ask('POST', '/api/sessions', t.room.coachToken, { roomId: t.room.roomId, ...more })
      expect(reply.status).toBe(400)
      expect(await reply.json()).toMatchObject({ field: Object.keys(more)[0] })
    }
    expect(await env.DB.prepare('SELECT count(*) AS n FROM sessions WHERE room = ?').bind(t.room.roomId).first()).toEqual({ n: 0 })
  })
  it('twice, even at once, gives one session', async () => {
    const t = await finished()
    const all = await Promise.all((await Promise.all([save(t), save(t), save(t)])).map((r) => r.json()))
    expect(all[1]).toEqual(all[0])
    expect(all[2]).toEqual(all[0])
    expect(await env.DB.prepare('SELECT count(*) AS n FROM sessions WHERE room = ?').bind(t.room.roomId).first()).toEqual({ n: 1 })
  })
  it('ids and keys are 128 random bits, and the database holds no key', async () => {
    const { t, made } = await savedOne()
    const other = await savedOne()
    for (const key of [made.id, made.deleteKey]) expect(key).toMatch(/^[\w-]{22}$/)
    expect(new Set([made.id, made.deleteKey, other.made.id, other.made.deleteKey, t.room.roomId, t.room.coachToken]).size).toBe(6)
    const { visitorToken } = await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })).json() as SessionOpened
    const all = JSON.stringify([await env.DB.prepare('SELECT * FROM sessions').all(), await env.DB.prepare('SELECT * FROM session_visitors').all()])
    for (const key of [made.deleteKey, visitorToken, t.room.coachToken, ...t.players.map((p) => p.token)]) expect(all).not.toContain(key)
  })
  it('a session outlives its room', async () => {
    const { t, made } = await savedOne()
    await inside(t, (room, ctx) => { room.saved = { ...room.saved, expires: 1 }; ctx.storage.kv.put('room', room.saved) })
    await runDurableObjectAlarm(t.stub)
    expect((await web(at(made.id))).status).toBe(200)
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(204)
    expect(await rowsLeft(made.id)).toEqual([0, 0, 0, 0])
  })
})

describe('deleting', () => {
  it('needs the coach key', async () => {
    const { t, made } = await savedOne()
    const { visitorToken } = await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })).json() as SessionOpened
    const other = await savedOne()
    for (const key of [undefined, visitorToken, made.id, t.players[0]!.token, t.screen.token, other.made.deleteKey]) expect((await ask('DELETE', at(made.id), key)).status).toBe(403)
    expect(await rowsLeft(made.id)).toEqual([1, 1, 1, 0])
  })
  it('empties the database and the room, and nothing reads back', async () => {
    const { t, made } = await savedOne()
    const { visitorToken } = await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })).json() as SessionOpened
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(204)
    expect(await rowsLeft(made.id)).toEqual([0, 0, 0, 0])
    expect(await inside(t, (room, ctx) => [room.saved, [...ctx.storage.kv.list()].length])).toEqual([null, 0])
    const after = [
      await web(at(made.id)), await ask('GET', at(made.id), visitorToken), await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine }),
      await ask('DELETE', at(made.id), made.deleteKey), await save(t),
    ]
    const phone = await Phone.open(t.room.roomId)
    await expect(phone.next()).rejects.toThrow('socket closed with 4004')
    for (const reply of after) {
      expect(reply.status).toBe(404)
      expect(leaks(await reply.text(), t, made)).toEqual([])
    }
  })
  it('a save at the same moment cannot bring it back', async () => {
    const { t, made } = await savedOne()
    // The room's own way to the database is slow here, so without its turn-taking the save would always finish last.
    const slow = { prepare: (sql: string) => env.DB.prepare(sql), batch: async (all: D1PreparedStatement[]) => { await scheduler.wait(300); return env.DB.batch(all) } }
    await inside(t, (room) => { room.env = { ...(room.env as object), DB: slow } })
    const saving = save(t)
    await scheduler.wait(50)
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(204)
    expect((await saving).status).toBe(410)
    expect(await rowsLeft(made.id)).toEqual([0, 0, 0, 0])
  })
  it('leaves another session alone', async () => {
    const [one, two] = [await savedOne(), await savedOne()]
    await ask('DELETE', at(one.made.id), one.made.deleteKey)
    expect(await rowsLeft(two.made.id)).toEqual([1, 1, 0, 0])
    expect((await two.t.screen.now()).phase).toBe('finished')
  })
})

/** A database that breaks at the first request that matches, with an error that quotes what it was given. */
const broken = (at: RegExp, says = 'D1_ERROR: no such table: x: SQLITE_ERROR') => ({
  prepare(sql: string) { if (at.test(sql)) throw new Error(says); return env.DB.prepare(sql) }, batch: (all: D1PreparedStatement[]) => env.DB.batch(all),
}) as unknown as D1Database
const withEnv = (change: Partial<typeof env>, method: string, path: string, key?: string, body?: unknown) =>
  worker.fetch(new Request(`https://duck.test${path}`, { method, headers: key ? { authorization: `Bearer ${key}` } : {}, ...(body !== undefined && { body: JSON.stringify(body) }) }) as never, { ...env, ...change })

describe('a delete that breaks half way', () => {
  const halfway = { ...env.DB, prepare: (sql: string) => env.DB.prepare(sql), batch: (all: D1PreparedStatement[]) => env.DB.batch([...all, env.DB.prepare('SELECT * FROM nothing_here')]) } as unknown as D1Database
  const lost = { getByName: () => ({ forgetSession: () => Promise.reject(new Error('the room did not answer')) }) } as unknown as typeof env.ROOMS
  const kept = [1, 1, 1, 0], closed = [0, 0, 0, 1]
  it.each([
    ['delete, find the session', { DB: broken(/UNION ALL/) }, kept, 200, 201],
    ['delete, close the link', { DB: halfway }, kept, 200, 201],
    ['delete, empty the room', { ROOMS: lost }, closed, 404, 410],
    ['delete, clear the note', { DB: broken(/^DELETE FROM deleting/) }, closed, 404, 404],
  ])('at "%s" can be done again with the same key, and nothing comes back', async (step, change, rows, link, saveAgain) => {
    const { t, made } = await savedOne()
    const { visitorToken } = await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })).json() as SessionOpened
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await withEnv(change, 'DELETE', at(made.id), made.deleteKey)).status).toBe(503)
    expect(log.mock.calls.flat().join()).toContain(`failed: ${step} | Error`)
    expect(await rowsLeft(made.id)).toEqual(rows)
    for (const key of [undefined, visitorToken]) expect((await ask('GET', at(made.id), key)).status).toBe(link)
    expect((await save(t)).status).toBe(saveAgain)
    expect(await rowsLeft(made.id)).toEqual(rows)
    expect((await ask('DELETE', at(made.id), visitorToken)).status).toBe(403)
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(204)
    expect(await rowsLeft(made.id)).toEqual([0, 0, 0, 0])
    expect((await save(t)).status).toBe(404)
    expect((await web(at(made.id))).status).toBe(404)
  })
  it('a room that cannot empty itself stays whole, so the next try really empties it', async () => {
    const { t, made } = await savedOne()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // The storage itself refuses once.
    await inside(t, (_, ctx) => { ctx.storage.deleteAll = () => { delete (ctx.storage as Partial<DurableObjectStorage>).deleteAll; return Promise.reject(new Error('storage')) } })
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(503)
    expect((await web(at(made.id))).status).toBe(404)
    expect(await inside(t, (room, ctx) => [room.saved?.state.phase, [...ctx.storage.kv.list()].length])).toEqual(['finished', 1])
    expect((await save(t)).status).toBe(410)
    expect((await ask('DELETE', at(made.id), made.deleteKey)).status).toBe(204)
    expect(await inside(t, (room, ctx) => [room.saved, [...ctx.storage.kv.list()].length])).toEqual([null, 0])
    expect(await rowsLeft(made.id)).toEqual([0, 0, 0, 0])
  })
})

it('a 503 logs the step and the kind of error, and never a key, a sentence or a drawing', async () => {
  const { t, made } = await savedOne()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const wording = (await (await web(at(made.id))).json() as SessionClosed).round.wording
  const says = `D1_ERROR: near "${wording}" ${JSON.stringify(mine)} ${made.deleteKey} ${t.room.coachToken}: SQLITE_ERROR`
  const asked: [string, RegExp, string, string, string?, unknown?][] = [
    ['read, find the round', /^SELECT round/, 'GET', at(made.id)],
    ['read, find the visitor', /^SELECT draft/, 'GET', at(made.id), 'a'.repeat(22)],
    ['lock, find the round', /^SELECT round/, 'POST', `${at(made.id)}/lock`, undefined, { draft: mine }],
    ['lock, keep the answer', /^INSERT INTO session_visitors/, 'POST', `${at(made.id)}/lock`, undefined, { draft: mine }],
    ['open, read the rounds', /^SELECT card/, 'POST', `${at(made.id)}/lock`, undefined, { draft: mine }],
  ]
  for (const [step, sql, method, path, key, body] of asked) {
    log.mockClear()
    expect((await withEnv({ DB: broken(sql, says) }, method, path, key, body)).status).toBe(503)
    expect(log.mock.calls).toEqual([[`failed: ${step} | Error D1_ERROR SQLITE_ERROR`]])
  }
  const other = await finished()
  await inside(other, (room) => { room.env = { ...(room.env as object), DB: broken(/^INSERT/, says) } })
  log.mockClear()
  expect((await save(other)).status).toBe(503)
  expect(log.mock.calls).toEqual([['failed: save, write the rows | Error D1_ERROR SQLITE_ERROR']])
})

it('one link cannot fill the database', async () => {
  const { made } = await savedOne()
  let last = ''
  for (let i = 0; i < MAX_VISITORS + 3; i++) last = (await (await ask('POST', `${at(made.id)}/lock`, undefined, { draft: mine })).json() as SessionOpened).visitorToken
  expect(await rowsLeft(made.id)).toEqual([1, 1, MAX_VISITORS, 0])
  expect(await (await ask('GET', at(made.id), last)).json()).toHaveProperty('session')
})

it('sessions are never listed, and other methods and sites are refused', async () => {
  const { made } = await savedOne()
  expect((await web('/api/sessions')).status).toBe(405)
  expect((await web('/api/sessions/')).status).toBe(404)
  expect((await ask('PUT', at(made.id), made.deleteKey)).status).toBe(405)
  expect((await web(`${at(made.id)}/lock`)).status).toBe(405)
  expect((await web(at(made.id), { method: 'DELETE', headers: { origin: 'https://other.example', authorization: `Bearer ${made.deleteKey}` } })).status).toBe(403)
  expect(await rowsLeft(made.id)).toEqual([1, 1, 0, 0])
})

it('when the database is down, the room keeps the session and says so', async () => {
  const t = await finished()
  await inside(t, (room) => { room.env = { ...(room.env as object), DB: { prepare() { throw new Error('down') } } } })
  expect((await save(t)).status).toBe(503)
  expect((await t.screen.now()).phase).toBe('finished')
  await inside(t, (room) => { room.env = { ...(room.env as object), DB: env.DB } })
  expect((await save(t)).status).toBe(201)
})
