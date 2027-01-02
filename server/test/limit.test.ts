// How many rooms may open in a day, from one internet address and on the whole site. Only opening is limited. The addresses here are made up (madeUp: true).
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker, { type Env } from '../src/index.ts'
import { ADDRESS_ROOMS, SITE_ROOMS, caller } from '../src/limit.ts'
import { Phone, arrow, lock, sitDown, startRound, web } from './help.ts'

const HOME = '203.0.113.7'
const NOON = Date.UTC(2027, 0, 29, 12)
const DAY = 24 * 60 * 60 * 1000
const from = (address: string | null, path = '/api/rooms', init: RequestInit = { method: 'POST' }) =>
  new Request(`https://duck.test${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(address && { 'cf-connecting-ip': address }) } })
const ask = (request: Request, more: object = {}) => worker.fetch(request as never, { ...env, ...more } as Env)
const open = (address: string | null) => ask(from(address))
const counter = () => env.COUNTER.getByName('rooms')
const count = async (rooms: number, address: (n: number) => string) => { for (let n = 0; n < rooms; n++) await counter().open(address(n)) }
const kept = () => runInDurableObject(counter(), async (_it, ctx) => ({ text: JSON.stringify([...ctx.storage.kv.list()]), alarm: await ctx.storage.getAlarm() }))
const at = (time: number) => vi.spyOn(Date, 'now').mockReturnValue(time)

beforeEach(() => runInDurableObject(counter(), (_it, ctx) => ctx.storage.deleteAll()))
afterEach(() => vi.restoreAllMocks())

it('one address opens its rooms for the day, then is told when to come back, and nobody else is stopped', async () => {
  at(NOON)
  await count(ADDRESS_ROOMS - 1, () => HOME)
  expect((await open(HOME)).status).toBe(201)
  const refused = await open(HOME)
  expect(refused.status).toBe(429)
  expect(refused.headers.get('retry-after')).toBe(String(12 * 60 * 60))
  expect(refused.headers.get('cache-control')).toBe('no-store')
  expect(await refused.json()).toEqual({ field: 'rooms', why: 'This internet connection has opened all its rooms for today.', fix: 'Play solo now. New rooms open again at midnight UTC.' })
  expect((await open('203.0.113.8')).status).toBe(201)
})

it('a team all day, two runs of the 20 rooms and every start of the robot fit', async () => {
  // A team, or a few that share one address: a new room every ten minutes for twelve hours.
  expect(ADDRESS_ROOMS).toBeGreaterThanOrEqual(72)
  // The robot starts up to 72 times a day and tries again once, mostly from other addresses. On its worst day, and with one address that takes all it may, 100 rooms are left.
  expect(SITE_ROOMS).toBeGreaterThanOrEqual(2 * 72 + ADDRESS_ROOMS + 100)
  for (let run = 0; run < 2; run++) {
    const replies = await Promise.all(Array.from({ length: 20 }, () => open(HOME)))
    expect(replies.map((r) => r.status)).toEqual(Array(20).fill(201))
  }
})

it('the address is never kept or logged, only a hash with a secret that is new each day', async () => {
  const lines = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')]
  const clock = at(NOON)
  const made = await (await open(HOME)).json() as { roomId: string }
  const first = await kept()
  const room = await runInDurableObject(env.ROOMS.getByName(made.roomId), (_it, ctx) => JSON.stringify([...ctx.storage.kv.list()]))
  for (const text of [first.text, room]) {
    expect(text).not.toContain('203.0.113')
    // Without the secret anybody could try every address there is.
    for (const how of ['hex', 'base64', 'base64url'] as const) expect(text).not.toContain(createHash('sha256').update(HOME).digest(how))
  }
  for (const line of lines) expect(line).not.toHaveBeenCalled()
  const marks = (text: string) => text.match(/[\w-]{40,}/g) ?? []
  expect(marks(first.text)).toHaveLength(2) // the secret and one hash
  clock.mockReturnValue(NOON + DAY)
  await open(HOME)
  const next = marks((await kept()).text)
  expect(next).toHaveLength(2)
  for (const old of marks(first.text)) expect(next).not.toContain(old)
})

it('at midnight UTC everything about the day is deleted, also when nobody comes', async () => {
  const clock = at(NOON)
  await open(HOME)
  expect((await kept()).alarm).toBe(NOON + DAY / 2)
  clock.mockReturnValue(NOON + DAY / 2)
  await runDurableObjectAlarm(counter())
  expect(await kept()).toEqual({ text: '[]', alarm: null })
})

it('a late alarm of yesterday leaves the count of today alone', async () => {
  const clock = at(NOON)
  await count(ADDRESS_ROOMS, () => HOME)
  clock.mockReturnValue(NOON + DAY)
  expect((await open(HOME)).status).toBe(201) // a new day
  await count(ADDRESS_ROOMS, () => HOME)
  await runDurableObjectAlarm(counter())
  expect((await open(HOME)).status).toBe(429)
  expect((await kept()).alarm).toBe(NOON + DAY + DAY / 2)
})

it('when the whole site is near its daily limit only new rooms stop', async () => {
  at(Date.now())
  const t = await sitDown()
  await count(SITE_ROOMS, (n) => `198.51.100.${n}`)
  for (const address of ['203.0.113.99', null]) {
    const refused = await open(address)
    expect(refused.status).toBe(429)
    expect(await refused.json()).toEqual({ field: 'rooms', why: 'Rooms are full for today.', fix: 'Play solo now. New rooms open again at midnight UTC.' })
  }
  // The open room plays on and ends, somebody can still come back to it, and it is saved and read.
  await startRound(t)
  for (const seat of [1, 2, 3, 4, 5] as const) expect((await lock(t, seat)).refused).toBeNull()
  expect((await Phone.join(t.room.roomId, { token: t.room.coachToken })).role).toBe('coach')
  expect((await t.coach.ask({ type: 'reveal', roundId: 'round-1' })).view.phase).toBe('revealed')
  await t.coach.ask({ type: 'finish', roundId: 'round-1', who: 'a', withWhat: 'b', when: 'c', skipIf: 'd', leftOpen: true })
  const saved = await ask(from(HOME, '/api/sessions', { method: 'POST', headers: { authorization: `Bearer ${t.room.coachToken}` }, body: JSON.stringify({ roomId: t.room.roomId }) }))
  expect(saved.status).toBe(201)
  const { id } = await saved.json() as { id: string }
  expect((await web(`/api/sessions/${id}`)).status).toBe(200)
  expect((await web('/solo/now')).status).toBe(200)
})

it('nothing but opening a room asks the counter', async () => {
  const COUNTER = { getByName: vi.fn(() => ({ open: async () => 'open' })) }
  const made = await (await ask(from(HOME), { COUNTER })).json() as { roomId: string }
  expect(COUNTER.getByName).toHaveBeenCalledTimes(1)
  for (const request of [
    from(HOME, `/api/rooms/${made.roomId}/socket`, { headers: { upgrade: 'websocket' } }), from(HOME, '/api/health', {}), from(HOME, '/solo/now', {}), from(HOME, '/api/rooms', {}),
    from(HOME, '/api/sessions', { method: 'POST', body: JSON.stringify({ roomId: made.roomId }) }), from(HOME, `/api/sessions/${made.roomId}/lock`, { method: 'POST', body: JSON.stringify({ draft: arrow(1) }) }),
  ]) await ask(request, { COUNTER })
  expect(COUNTER.getByName).toHaveBeenCalledTimes(1)
})

it('rooms still open when the counter breaks, says nothing we know, is not there or takes too long', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = (answer: () => unknown) => ({ COUNTER: { getByName: () => ({ open: answer }) } })
  expect((await ask(from(HOME), broken(async () => { throw new Error(`no answer for ${HOME}`) }))).status).toBe(201)
  expect((await ask(from(HOME), broken(async () => undefined))).status).toBe(201)
  expect((await ask(from(HOME), { COUNTER: undefined })).status).toBe(201)
  const start = performance.now()
  expect((await ask(from(HOME), broken(() => new Promise(() => {})))).status).toBe(201)
  expect(performance.now() - start).toBeLessThan(4000) // our page gives up after 8 seconds
  expect(log).toHaveBeenCalled()
  expect(JSON.stringify(log.mock.calls)).not.toContain('203.0.113')
})

it('a request without an address counts for the site only, and this computer is not counted at all', async () => {
  expect((await open(null)).status).toBe(201)
  expect((await kept()).text).toContain('"rooms":1,"from":{}')
  for (const address of ['127.0.0.1', '::1']) expect((await open(address)).status).toBe(201)
  expect((await kept()).text).toContain('"rooms":1,"from":{}')
})

it('a computer with many addresses of the newer kind is still one caller', () => {
  expect(caller(HOME)).toBe(HOME)
  expect(caller('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(caller('2001:db8:1:2::1'))
  expect(caller('2001:db8:1:2::1')).not.toBe(caller('2001:db8:1:3::1'))
  expect(caller('2001:db8::1')).toBe(caller('2001:0db8:0000:0000:5::'))
})
