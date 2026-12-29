import { afterEach, expect, it, vi } from 'vitest'
import { requestLiveTicket } from './liveTicket.ts'
import { roomKind } from './roomKind.ts'

const code = (n: number) => 'Made_up-example-code'.padEnd(21, '_') + n
const ticket = { roomId: code(0), coachToken: code(1), screenCode: code(2), seatCodes: [3, 4, 5, 6, 7].map(code), madeUp: true }

it('asks for a made-up room when the page needs one', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  await requestLiveTicket(new AbortController().signal, true)
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/rooms?made-up', expect.objectContaining({ method: 'POST' }))
})

const ask = () => requestLiveTicket(new AbortController().signal)

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('chooses the room kind from the whole id', () => {
  expect(roomKind(ticket.roomId)).toBe('live')
  expect(roomKind('AB2CD')).toBe('practice')
  for (const id of [null, '', 'https://example.test', ticket.roomId + 'A', 'ab/cd', ticket.roomId.slice(1)]) {
    expect(roomKind(id)).toBeNull()
  }
})

it('opens a room with a POST and accepts the server ticket unchanged', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(ticket, { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  await expect(ask()).resolves.toEqual(ticket)
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/rooms', { method: 'POST', signal: expect.any(AbortSignal) })
})

it.each([
  ['HTML', () => new Response('<html></html>', { status: 201 })],
  ['wrong status', () => Response.json(ticket, { status: 200 })],
  ['missing seats', () => Response.json({ ...ticket, seatCodes: [] }, { status: 201 })],
  ['bad key', () => Response.json({ ...ticket, coachToken: 'short' }, { status: 201 })],
  ['practice id', () => Response.json({ ...ticket, roomId: 'ab2cd' }, { status: 201 })],
])('falls back for %s', async (_name, response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()))
  await expect(ask()).resolves.toBeNull()
})

it('falls back for a network error without exposing the response', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(ticket.coachToken)))
  await expect(ask()).resolves.toBeNull()
})

it.each(['headers', 'body'])('gives up after three seconds waiting for %s', async (where) => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', (_path: string, { signal }: RequestInit) => {
    const pending = () => new Promise<never>((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason), { once: true })
    })
    return where === 'headers' ? pending() : Promise.resolve({ status: 201, json: pending })
  })
  const done = vi.fn()
  const result = ask().then(done)
  await vi.advanceTimersByTimeAsync(2999)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await result
  expect(done).toHaveBeenCalledExactlyOnceWith(null)
})
