// Arrows and walls, in a live room and in a saved session. The arrow through a wall is the one from docs/agent-tasks/2026-12-28-wall-path.md.
import { runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { Draft, Point, SessionCreated, SessionOpened } from '@duck/contracts'
import { beforeEach, describe, expect, it } from 'vitest'
import made from '../../content/made-up/room-rounds.json' with { type: 'json' }
import { ROUNDS, WORDS, type Table, arrow, inside, lock, sitDown, startRound, waitThirtySeconds, web } from './help.ts'

const plain = (path: Point[]): Draft => ({ path, leaveAt: 0, stamp: null, endLevel: 0 })
/** Where seat 1 stands. There is a wall of the made-up map straight above, and open floor to the left. */
const DOT = (({ x, y }) => ({ x, y }))(ROUNDS[0]!.scene.players.find((p) => p.seat === 1)!)
const THROUGH = plain([DOT, { x: DOT.x, y: 36 }])
const AROUND = plain([DOT, { x: DOT.x - 4, y: DOT.y - 2 }])
const BLOCKED = plain([DOT, { x: DOT.x - 6, y: DOT.y }])
const BEHIND = { field: 'path', why: 'That is behind a wall.', fix: 'Drag from your dot and go around it.' }

const seatOne = (t: Table, draft: Draft) => t.players[0]!.ask({ type: 'lock', roundId: 'round-1', draft })
async function finish(t: Table) {
  for (const seat of [2, 3, 4, 5] as const) await lock(t, seat)
  await waitThirtySeconds(t)
  await t.coach.ask({ type: 'reveal', roundId: 'round-1' })
  expect((await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'Seat 1', withWhat: 'a drone', when: 'before we go', skipIf: 'you see it is gone', leftOpen: true })).refused).toBeNull()
}
const save = async (t: Table) => await (await web('/api/sessions', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) })).json() as SessionCreated
const visit = (id: string, draft: Draft) => web(`/api/sessions/${id}/lock`, { method: 'POST', body: JSON.stringify({ draft }) })
const rows = async () => (await env.DB.prepare('SELECT count(*) AS n FROM session_visitors').first<{ n: number }>())!.n

describe('a live room', () => {
  it('refuses an arrow through a wall, says what to do, and takes the next one', async () => {
    const t = await sitDown()
    await startRound(t)
    const me = t.players[0]!
    await me.sync()
    me.send({ type: 'lock', roundId: 'round-1', draft: THROUGH })
    const said = await me.sync()
    expect(said[0]).toEqual({ type: 'refused', ...BEHIND })
    expect(said[1]).toMatchObject({ type: 'view', view: { phase: 'drawing', mine: null, round: { id: 'round-1', wording: WORDS } } }) // the same round, so the page keeps the drawing
    expect(await inside(t, (room) => room.saved.state.now.answers)).toEqual([])
    expect((await seatOne(t, AROUND)).refused).toBeNull()
    expect(await inside(t, (room) => room.saved.state.now.answers.map((a) => a.path))).toEqual([AROUND.path])
  })
  it('one that was opened before this rule keeps every arrow it has, to the end and in the saved session', async () => {
    const t = await sitDown()
    await startRound(t)
    await inside(t, (room, ctx) => {
      const { now } = room.saved.state
      room.saved = { ...room.saved, state: { ...room.saved.state, now: { ...now, answers: [{ ...THROUGH, seat: 1, roundId: 'round-1' }] } } }
      ctx.storage.kv.put('room', room.saved)
    })
    expect((await seatOne(t, AROUND)).refused).toBeNull() // a repeated lock gets the first answer back
    await finish(t)
    const { id } = await save(t)
    const opened = await (await visit(id, AROUND)).json() as SessionOpened
    expect(opened.session.rounds[0]!.answers[0]!.path).toEqual(THROUGH.path)
  })
})

describe('a saved session', () => {
  it('refuses a visitor the same arrow, writes nothing and shows nothing', async () => {
    const t = await sitDown()
    await startRound(t)
    await seatOne(t, AROUND)
    await finish(t)
    const { id } = await save(t)
    const before = await rows()
    const reply = await visit(id, THROUGH)
    expect([reply.status, await reply.json()]).toEqual([422, BEHIND])
    expect(await rows()).toBe(before)
    expect((await visit(id, AROUND)).status).toBe(200)
  })
})

describe('match rounds', () => {
  const set = (name: string, value: string) => env.DB.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').bind(name, value).run()
  const upload = async (version: string, walls: Point[][], as: 'world' | 'maps' = 'world') => {
    const floor = { madeUp: false, name: 'Pondside', size: { w: 76, h: 52 }, walls, places: [] }
    const rounds = JSON.parse(JSON.stringify(made)) as typeof made
    rounds.madeUp = false
    for (const s of rounds.scenes) s.scene.madeUp = false
    const put = (name: string, value: unknown) => [0, 1].map((n) => env.DB.prepare('INSERT INTO match_files VALUES (?, ?, ?, ?)')
      .bind(version, name, n, n ? JSON.stringify(value).slice(30) : JSON.stringify(value).slice(0, 30)))
    await env.DB.batch([
      env.DB.prepare('INSERT INTO match_versions VALUES (?, 1)').bind(version), ...put('rooms', rounds),
      ...put('solo/world', as === 'world' ? floor : { ...floor, name: 'Elsewhere' }), ...put('solo/maps', { madeUp: false, maps: as === 'maps' ? [floor] : [] }),
    ])
    await set('MATCH_VERSION', version)
  }
  /** Not a wall of the made-up map. It stands between seat 1 and AROUND. */
  const WALL = [{ x: DOT.x - 3, y: 40 }, { x: DOT.x - 1.1, y: 40 }, { x: DOT.x - 1.1, y: 51 }, { x: DOT.x - 3, y: 51 }]
  const start = async () => {
    const t = await sitDown()
    await startRound(t)
    expect(await inside(t, (room) => room.saved.state.now.record!.scene.madeUp)).toBe(false)
    return t
  }
  beforeEach(async () => {
    await env.DB.batch(['match_files', 'match_versions', 'settings'].map((name) => env.DB.prepare(`DELETE FROM ${name}`)))
    await set('DATA_MODE', 'match')
  })

  for (const as of ['world', 'maps'] as const) it(`use the walls that were uploaded with them, from ${as}`, async () => {
    await upload('v1', [WALL], as)
    const t = await start()
        expect((await seatOne(t, BLOCKED)).why).toBe(BEHIND.why)
    expect((await seatOne(t, THROUGH)).refused).toBeNull() // the made-up wall is not on this map
    await finish(t)
    const { id } = await save(t)
    const reply = await visit(id, BLOCKED)
    expect([reply.status, await reply.json()]).toEqual([422, BEHIND])
    expect((await visit(id, THROUGH)).status).toBe(200)
  })
  it('an upload in the middle of a round: a page may have the old walls or the new ones, so only an arrow through both is refused', async () => {
    await upload('v1', [WALL])
    const t = await start()
    await upload('v2', [WALL.map((p) => ({ ...p, y: p.y - 20 }))])
    expect((await seatOne(t, BLOCKED)).refused).toBeNull()
  })
  it('a visitor whose page is older than the newest upload is held to that older map too', async () => {
    await upload('v1', [])
    const t = await start()
    await finish(t)
    const { id } = await save(t)
    await upload('v2', [WALL])
    expect((await visit(id, BLOCKED)).status).toBe(200)
  })
  it('a visitor whose page shows another upload keeps an arrow that is clear there, until that upload is deleted', async () => {
    await upload('v0', [])
    await upload('v1', [WALL])
    const t = await start()
    await finish(t)
    const { id } = await save(t)
        expect((await visit(id, BLOCKED)).status).toBe(200)
    await env.DB.prepare("UPDATE match_versions SET ready = -1 WHERE version = 'v0'").run()
    expect((await visit(id, BLOCKED)).status).toBe(422)
  })
  it('a room reads the walls of its own upload, and only once', async () => {
    await upload('v0', [])
    await upload('v1', [WALL])
    const t = await start()
    const asked: string[] = []
    await inside(t, (room) => {
      const db = { prepare: (sql: string) => {
        const real = env.DB.prepare(sql)
        return !sql.includes('match_files') ? real : { bind: (...of: string[]) => { asked.push(of.join(' ')); return real.bind(...of) } }
      } }
      Object.assign(room, { env: { ...env, DB: db } })
    })
        for (let n = 0; n < 3; n++) expect((await seatOne(t, BLOCKED)).why).toBe(BEHIND.why)
    for (const seat of [2, 3, 4, 5] as const) expect((await lock(t, seat)).refused).toBeNull()
    expect(asked.sort()).toEqual(['v1 solo/maps', 'v1 solo/world'])
    expect(await inside(t, (_, ctx) => (ctx.storage.kv.get<{ walls: unknown }[]>('floors'))![0]!.walls)).toEqual([WALL]) // kept with the room, also while it sleeps
  })
  it('walls that could not be read are asked for again at the next arrow', async () => {
    await upload('v1', [WALL])
    const t = await start()
    await env.DB.prepare("UPDATE match_files SET name = 'away' || name WHERE name LIKE 'solo/%'").run()
    expect((await lock(t, 2)).refused).toBeNull()
    await env.DB.prepare("UPDATE match_files SET name = substr(name, 5) WHERE name LIKE 'away%'").run()
    expect((await seatOne(t, BLOCKED)).why).toBe(BEHIND.why)
  })
  it('no walls, or walls that cannot be read: the room goes on and takes the arrow', async () => {
    await upload('v1', [WALL])
    const t = await start()
    await env.DB.prepare("UPDATE match_files SET body = '{' WHERE name LIKE 'solo/%'").run()
    expect((await seatOne(t, THROUGH)).refused).toBeNull()
    expect(await runInDurableObject(t.stub, (room) => (room as unknown as { saved: { state: { now: { answers: unknown[] } } } }).saved.state.now.answers.length)).toBe(1)
  })
  it('five phones that lock at the same moment are all counted once', async () => {
    await upload('v1', [WALL])
    const t = await start()
    for (const p of t.players) p.send({ type: 'lock', roundId: 'round-1', draft: arrow(p.role as 1) })
    await Promise.all(t.players.map((p) => p.sync()))
    expect(await inside(t, (room) => room.saved.state.now.answers.map((a) => a.seat))).toEqual([1, 2, 3, 4, 5])
  })
})
