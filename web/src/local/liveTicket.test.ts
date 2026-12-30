import { afterEach, expect, it, vi } from 'vitest'
import { forgetCoach, recentCoach, requestLiveTicket, seatKey, storeCoach, storeSeat } from './liveTicket.ts'
import { roomKind } from './roomKind.ts'
import { connect, type Heard } from './link.ts'

const code = (n: number) => 'Made_up-example-code'.padEnd(21, '_') + n
const ticket = { roomId: code(0), coachToken: code(1), screenCode: code(2), seatCodes: [3, 4, 5, 6, 7].map(code), madeUp: true }

function browser() {
  vi.useFakeTimers()
  const data: Record<string, string> = {}
  vi.stubGlobal('localStorage', Object.defineProperties(data, {
    getItem: { value: (key: string) => data[key] ?? null },
    setItem: { value: (key: string, value: string) => { data[key] = value } },
    removeItem: { value: (key: string) => { delete data[key] } },
  }))
  return data
}

it('keeps just the newest live coach and ignores a different season', () => {
  const data = browser()
  storeCoach({ ...ticket, roomId: 'abcde' })
  expect(Object.keys(data)).toHaveLength(0)
  storeCoach(ticket)
  const next = { ...ticket, roomId: code(8) }
  storeCoach(next)
  forgetCoach(ticket.roomId)
  expect(recentCoach()?.roomId === next.roomId).toBe(true)
  const [slot] = Object.keys(data)
  const row = JSON.parse(data[slot!]!)
  expect(row.season).toBe('sample')
  expect(row.madeAt).toBe(Date.now())
  expect(Object.hasOwn(row, 'madeUp')).toBe(false)
  data[slot!] = JSON.stringify({ ...row, season: 'different' })
  expect(!!recentCoach()).toBe(false)
  storeCoach(next)
  forgetCoach(next.roomId)
  expect(!!recentCoach()).toBe(false)
})

it('expires the coach and each seat a day after first use, including the screen', () => {
  const data = browser()
  const { roomId, seatCodes, screenCode } = ticket
  const codes = [...seatCodes, screenCode]
  storeCoach(ticket)
  codes.forEach((invite, i) => storeSeat(roomId, invite, code(i)))
  vi.advanceTimersByTime(86_399_999)
  expect(!!recentCoach()).toBe(true)
  codes.forEach((invite, i) => expect(seatKey(roomId, invite) === code(i)).toBe(true))
  expect(!!seatKey(code(8), screenCode)).toBe(false)
  storeSeat(roomId, screenCode, code(5))
  vi.advanceTimersByTime(1)
  expect(!!recentCoach()).toBe(false)
  expect(Object.keys(data).length).toBe(0)
})

it('uses the confirmed seat in a new tab and leaves a different seat alone', () => {
  browser()
  const { roomId, seatCodes } = ticket
  const join = (seatCode: string) => {
    browserTab()
    let events!: Heard
    let returned = false
    const link = connect({ roomId, seatCode, dial: (_, heard) => {
      events = heard
      return { close() {}, send(msg) { returned = msg.type === 'hello' && 'token' in msg && msg.token === code(9) } }
    } })
    events.open()
    return { link, events, returned }
  }
  function browserTab() {
    const tab = new Map<string, string>()
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k), setItem: (k: string, value: string) => tab.set(k, value) })
  }
  const first = join(seatCodes[0]!)
  expect(first.returned).toBe(false)
  first.events.message({ type: 'welcome', role: 1, token: code(9) })
  first.link.close()
  expect(join(seatCodes[1]!).returned).toBe(false)
  expect(join(seatCodes[0]!).returned).toBe(true)
})

it('falls back to the original tab when cross-tab storage is blocked', () => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', undefined)
  const tab = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    setItem: (k: string, text: string) => tab.set(k, text),
    getItem: (k: string) => tab.get(k) ?? null,
    removeItem: (k: string) => tab.delete(k),
  })
  expect(storeCoach(ticket)).toBe(true)
  expect(recentCoach(ticket.roomId)?.roomId === ticket.roomId).toBe(true)
  expect(!!recentCoach(code(9))).toBe(false)
  vi.advanceTimersByTime(86_400_000)
  expect(!!recentCoach(ticket.roomId)).toBe(false)
})

it('works without browser storage', () => {
  vi.stubGlobal('localStorage', undefined)
  vi.stubGlobal('sessionStorage', undefined)
  expect(storeCoach(ticket)).toBe(false)
  expect(recentCoach()).toBeNull()
  expect(storeSeat(ticket.roomId, ticket.screenCode, code(9))).toBe(false)
  expect(seatKey(ticket.roomId, ticket.screenCode)).toBeNull()
})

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
