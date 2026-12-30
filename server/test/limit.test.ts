// How many rooms one internet connection may open. Only opening is limited. The addresses here are made up (madeUp: true).
import { env, exports } from 'cloudflare:workers'
import { afterEach, expect, it, vi } from 'vitest'
import worker, { type Env } from '../src/index.ts'
import { caller } from '../src/limit.ts'
import config from '../wrangler.jsonc?raw'
import { Phone } from './help.ts'

const URL_ = 'https://duck.test/api/rooms'
const from = (address: string | null, init: RequestInit = { method: 'POST' }) =>
  new Request(URL_, { ...init, headers: address ? { 'cf-connecting-ip': address } : {} })
const open = (address: string | null) => exports.default.fetch(from(address))
/** The worker with another limit, or none. */
const openWith = (ROOM_LIMIT: unknown, request = from('203.0.113.9')) =>
  worker.fetch(request as never, { ...env, ROOM_LIMIT } as Env)
afterEach(() => vi.restoreAllMocks())

it('the numbers are 40 rooms in 60 seconds', () => {
  expect(config).toContain('"simple": { "limit": 40, "period": 60 }')
})

it('one connection opens 40 rooms, then is told when to try again, and nobody else is stopped', async () => {
  const replies = []
  // The count starts again each minute. 81 rooms cannot all fit, even over the turn of one.
  for (let i = 0; i < 81; i++) replies.push(await open('203.0.113.7'))
  expect(replies.slice(0, 40).map((r) => r.status)).toEqual(Array(40).fill(201))
  const refused = replies.find((r) => r.status !== 201)!
  expect(refused.status).toBe(429)
  expect(refused.headers.get('retry-after')).toBe('60')
  expect(refused.headers.get('cache-control')).toBe('no-store')
  expect(await refused.json()).toEqual({ field: 'rooms', why: 'Too many rooms were just opened from this internet connection.', fix: 'Wait one minute, then try again.' })
  expect((await open('203.0.113.8')).status).toBe(201)
}, 60_000)

it('joining and playing are never counted', async () => {
  const limit = vi.fn(async () => ({ success: true }))
  const made = await (await openWith({ limit })).json() as { roomId: string; coachToken: string }
  expect(limit).toHaveBeenCalledTimes(1)
  for (const request of [
    new Request(`${URL_}/${made.roomId}/socket`, { headers: { upgrade: 'websocket', 'cf-connecting-ip': '203.0.113.9' } }),
    new Request('https://duck.test/api/health', { headers: { 'cf-connecting-ip': '203.0.113.9' } }),
    new Request('https://duck.test/api/sessions', { method: 'POST', body: '{}', headers: { 'cf-connecting-ip': '203.0.113.9' } }),
    from('203.0.113.9', { method: 'GET' }),
  ]) await openWith({ limit }, request)
  expect(limit).toHaveBeenCalledTimes(1)
  // And the room that was opened can be joined.
  const coach = await Phone.join(made.roomId, { token: made.coachToken })
  expect(coach.role).toBe('coach')
})

it('rooms still open when the limit cannot be checked', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = { limit: async () => { throw new Error('no answer for 203.0.113.9') } }
  expect((await openWith(broken)).status).toBe(201)
  expect((await openWith(undefined)).status).toBe(201)
  expect((await openWith({ limit: async () => ({ success: false }) }, from(null))).status).toBe(201)
  expect(log).toHaveBeenCalledTimes(1)
  expect(String(log.mock.calls[0])).not.toContain('203.0.113')
})

it('no address is kept anywhere', async () => {
  const lines = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')]
  const made = await (await open('198.51.100.23')).json() as { roomId: string }
  const { runInDurableObject } = await import('cloudflare:test')
  const kept = await runInDurableObject(env.ROOMS.getByName(made.roomId), (_room, ctx) => JSON.stringify([...ctx.storage.kv.list()]))
  expect(kept).not.toContain('198.51.100')
  for (const line of lines) expect(line).not.toHaveBeenCalled()
})

it('a computer with many addresses of the newer kind is still one caller', () => {
  expect(caller('203.0.113.7')).toBe('203.0.113.7')
  expect(caller('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(caller('2001:db8:1:2::1'))
  expect(caller('2001:db8:1:2::1')).not.toBe(caller('2001:db8:1:3::1'))
  expect(caller('2001:db8::1')).toBe(caller('2001:0db8:0000:0000:5::'))
  expect(caller('::1')).toBe('0:0:0:0')
})
