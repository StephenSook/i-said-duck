import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { retryVisit, setVisit, switchVisit, updateTicket, forgetCoach, recentCoach, requestLiveTicket, seatKey, storeCoach, storeSeat, watchTickets } from './liveTicket.ts'
import { saveDetails } from '../ui/SaveSession.tsx'
import { roomKind } from './roomKind.ts'
import { connect, type Heard } from './link.ts'
import { SEATS } from './setup.ts'
import { openCoachRoom, roundChoice } from './coachRoom.ts'

const code = (n: number) => 'Made_up-example-code'.padEnd(21, '_') + n
const ticket = { roomId: code(0), coachToken: code(1), screenCode: code(2), seatCodes: [3, 4, 5, 6, 7].map(code), madeUp: true }

beforeEach(() => setVisit({ address: null }))

function storage() {
  const data: Record<string, string> = {}
  Object.defineProperties(data, {
    getItem: { value: (key: string) => data[key] ?? null },
    setItem: { value: (key: string, value: string) => { data[key] = value }, configurable: true },
    removeItem: { value: (key: string) => { delete data[key] } },
  })
  return data
}

function browser() {
  vi.useFakeTimers()
  const data = storage()
  vi.stubGlobal('localStorage', data)
  vi.stubGlobal('sessionStorage', storage())
  return data
}

function coachLine() {
  browser()
  storeCoach(ticket)
  let events!: Heard
  let sends = 0
  let online = true
  const link = connect({ roomId: ticket.roomId, token: ticket.coachToken, remember: false, dial: (_, heard) => {
    events = heard
    return { send(msg) { if (msg.type !== 'hello') sends++; return online }, close() {} }
  } })
  const update = (first: string | null = ticket.seatCodes[0]!) => events.message({ type: 'view', view: { phase: 'lobby', habits: [], seats: SEATS.map((seat, i) =>
    ({ seat, joined: seat === 2, code: seat === 2 ? null : seat === 1 ? first : ticket.seatCodes[i]! })) } })
  const greet = () => {
    events.open()
    events.message({ type: 'welcome', role: 'coach', token: ticket.coachToken })
    update()
  }
  greet()
  const change = () => link.send({ type: 'new-code', seat: 2 })
  const answer = (seat: 2 | 3 = 2, value = code(8)) => events.message({ type: 'new-code', seat, code: value })
  return { link, events, greet, change, answer, update, sends: () => sends, offline: () => { online = false } }
}

it('only the requested seat can end the wait, even when a view arrives first', () => {
  const { change, answer, update, link, sends } = coachLine()
  change()
  answer(3)
  update()
  change()
  expect(sends()).toBe(1)
  expect(link.get().waiting).toBe(true)
  expect(recentCoach()?.seatCodes.includes(code(8))).toBe(false)
  answer()
  expect(link.get().waiting).toBe(false)
  expect(recentCoach()?.seatCodes[1] === code(8)).toBe(true)
  answer(2, code(9))
  expect(recentCoach()?.seatCodes[1] === code(8)).toBe(true)
  link.close()
})

it('never writes a late reply into the next room', () => {
  const { change, answer, link } = coachLine()
  change()
  storeCoach({ ...ticket, roomId: code(9) })
  answer()
  expect(recentCoach()?.roomId === code(9)).toBe(true)
  expect(recentCoach()?.seatCodes[1] === ticket.seatCodes[1]).toBe(true)
  link.close()
})

it('only a fresh press after a drop replaces the saved invite without extending its life', () => {
  const { change, answer, link, events, greet, sends, offline } = coachLine()
  const start = recentCoach()!.madeAt
  change()
  change()
  expect(sends()).toBe(1)
  events.lost('left')
  change()
  expect(link.get().held || link.get().waiting).toBe(false)
  greet()
  answer()
  expect(recentCoach()?.seatCodes.includes(code(8))).toBe(false)
  expect(sends()).toBe(1)
  vi.advanceTimersByTime(1000)
  change()
  answer(2, code(9))
  expect(sends()).toBe(2)
  expect(link.get().waiting).toBe(false)
  vi.stubGlobal('sessionStorage', storage())
  expect(recentCoach()?.madeAt).toBe(start)
  expect(recentCoach()?.seatCodes[1] === code(9)).toBe(true)
  expect(recentCoach()?.joined).toEqual([])
  offline()
  change()
  expect(sends()).toBe(3)
  expect(link.get().at).toBe('left')
  expect(link.get().held || link.get().waiting).toBe(false)
  link.close()
})

it('uses a fresh invite on the same phone and saves the new welcome for reload', () => {
  browser()
  const { roomId } = ticket
  storeSeat(roomId, ticket.seatCodes[1]!, code(8))
  expect(seatKey(roomId) === code(8)).toBe(true)
  let events!: Heard
  let usedInvite = false
  const link = connect({ roomId, seatCode: code(9), dial: (_, heard) => {
    events = heard
    return { send(msg) { usedInvite = msg.type === 'hello' && 'seatCode' in msg && msg.seatCode === code(9) && !('token' in msg) }, close() {} }
  } })
  events.open()
  expect(usedInvite).toBe(true)
  events.message({ type: 'welcome', role: 2, token: 't'.repeat(22) })
  link.close()
  expect(seatKey(roomId) === 't'.repeat(22)).toBe(true)
})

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

it('offers made-up rounds only for a known match lobby and a way back only in the tab that switched', async () => {
  browser()
  const id = ticket.roomId
  expect(roundChoice(id, [false, false])).toBe('made-up')
  for (const sources of [[], [false, true], [false, null], [null], [true]]) expect(roundChoice(id, sources)).toBeNull()
  const next = { ...ticket, roomId: code(8) }
  const send = vi.fn(async () => Response.json(next, { status: 201 }))
  vi.stubGlobal('fetch', send)
  await openCoachRoom(new AbortController().signal, { madeUp: true, stay: true }, vi.fn())
  expect(send).toHaveBeenCalledWith('/api/rooms?made-up', expect.anything())
  expect(roundChoice(next.roomId, [true])).toBe('real')
  expect(roundChoice(id, [true])).toBeNull()
  const own = sessionStorage
  vi.stubGlobal('sessionStorage', storage())
  expect(roundChoice(next.roomId, [true])).toBeNull()
  vi.stubGlobal('sessionStorage', own)
  // The normal request now gives made-up rounds. Do not keep offering the same switch.
  await openCoachRoom(new AbortController().signal, { madeUp: false, stay: true }, vi.fn())
  expect(send).toHaveBeenLastCalledWith('/api/rooms', expect.anything())
  expect(roundChoice(next.roomId, [true])).toBeNull()
})

it('keeps the old ticket while a switch waits, fails, or is cancelled by a seat joining', async () => {
  browser()
  storeCoach(ticket)
  const old = recentCoach()
  expect(old?.roomId).toBe(ticket.roomId)
  const limit = vi.fn()
  for (const status of [0, 429, 201]) {
    const cancel = new AbortController()
    vi.stubGlobal('fetch', async () => {
      if (!status) throw Error('offline')
      if (status === 201) cancel.abort()
      return Response.json({ ...ticket, roomId: code(8) }, { status })
    })
    const attempt = openCoachRoom(cancel.signal, { madeUp: status !== 429, stay: true }, limit)
    expect(recentCoach()).toEqual(old)
    await expect(attempt).resolves.toBeNull()
    expect(recentCoach()).toEqual(old)
  }
  expect(limit).toHaveBeenCalledOnce()
})

it('asks for a made-up room when the page needs one', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  await requestLiveTicket(new AbortController().signal, true)
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/rooms?made-up', expect.objectContaining({ method: 'POST' }))
})

it('says when the server has a limit on new rooms, and only then', async () => {
  const full = vi.fn()
  for (const status of [503, 404, 429]) {
    expect(full).not.toHaveBeenCalled()
    vi.stubGlobal('fetch', async () => new Response(null, { status }))
    await expect(requestLiveTicket(new AbortController().signal, false, full)).resolves.toBeNull()
  }
  expect(full).toHaveBeenCalledOnce()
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

it.each(['headers', 'body'])('gives up after eight seconds waiting for %s', async (where) => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', (_path: string, { signal }: RequestInit) => {
    const pending = () => new Promise<never>((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason), { once: true })
    })
    return where === 'headers' ? pending() : Promise.resolve({ status: 201, json: pending })
  })
  const done = vi.fn()
  const result = ask().then(done)
  await vi.advanceTimersByTimeAsync(7999)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await result
  expect(done).toHaveBeenCalledExactlyOnceWith(null)
})

const open = { address: null }
const judge = { address: '/solo/test/', judge: true }

it('withdraws an offer already on screen on expiry or a change of visit', () => {
  browser()
  const offers: boolean[] = []
  const stop = watchTickets(() => offers.push(!!recentCoach()))
  try {
    storeCoach(ticket)
    vi.advanceTimersByTime(86_400_000)
    storeCoach(ticket)
    switchVisit('judge')
    expect(offers).toEqual([true, false, true, false])
  } finally { stop() }
})

it('keeps existing tickets hidden on a malformed reply and saves new ones in the tab', () => {
  browser()
  storeCoach(ticket)
  setVisit({ address: '/solo/test/', judge: null } as unknown as typeof judge)
  expect(recentCoach()).toBeNull()
  expect(storeCoach({ ...ticket, roomId: code(8) })).toBe(true)
  setVisit(open)
  expect(recentCoach()?.roomId).toBe(ticket.roomId)
})

it('checks an unknown visit before choosing an existing room or reusing a seat', async () => {
  browser()
  setVisit(judge)
  storeCoach(ticket)
  storeSeat(ticket.roomId, ticket.screenCode, code(9))
  setVisit({})
  const ask = vi.fn().mockResolvedValue(Response.json(judge))
  vi.stubGlobal('fetch', ask)
  await retryVisit()
  expect(recentCoach()?.roomId).toBe(ticket.roomId)
  expect(seatKey(ticket.roomId)).toBe(code(9))
  await retryVisit()
  expect(ask).toHaveBeenCalledExactlyOnceWith('/solo/now', expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }))
})

it('bounds a second visit check and ignores a fault even with a valid body', async () => {
  const data = browser()
  setVisit({})
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(open, { status: 503 })))
  try {
    await retryVisit()
    expect(timeout).toHaveBeenCalledWith(1500)
    expect(storeCoach(ticket)).toBe(true)
    expect(Object.keys(data)).toHaveLength(0)
  } finally { timeout.mockRestore() }
})

it('a second failed check cannot overwrite the first room on the same tab', () => {
  browser()
  setVisit({})
  storeCoach(ticket)
  setVisit({})
  storeCoach({ ...ticket, roomId: code(8) })
  expect(recentCoach(ticket.roomId)?.roomId).toBe(ticket.roomId)
  forgetCoach(ticket.roomId)
  expect(recentCoach(ticket.roomId)).toBeNull()
  expect(recentCoach(code(8))?.roomId).toBe(code(8))
})

it('returns by room in the same tab after a failed check without sharing or renewing keys', () => {
  const data = browser()
  setVisit({})
  const { roomId, screenCode } = ticket
  expect(storeCoach(ticket)).toBe(true)
  expect(storeSeat(roomId, screenCode, code(9))).toBe(true)
  expect(Object.values(sessionStorage).map(text => JSON.parse(text).visit)).toEqual(['unknown', 'unknown'])
  for (const reply of [{}, open]) {
    setVisit(reply)
    expect(recentCoach(roomId)?.roomId).toBe(roomId)
    expect(seatKey(roomId)).toBe(code(9))
  }
  expect(recentCoach()).toBeNull()
  vi.advanceTimersByTime(86_399_999)
  updateTicket(roomId, [1])
  storeSeat(roomId, screenCode, code(9))
  expect(Object.keys(data)).toHaveLength(0)
  vi.advanceTimersByTime(1)
  expect(Object.keys(sessionStorage)).toHaveLength(0)
})

it.each(['open', 'judge'] as const)('clears tab-only keys when switching to %s', to => {
  browser()
  vi.stubGlobal('localStorage', undefined)
  setVisit(to === 'judge' ? open : judge)
  expect(storeCoach(ticket)).toBe(true)
  expect(storeSeat(ticket.roomId, ticket.screenCode, code(9))).toBe(true)
  expect(Object.keys(sessionStorage)).toHaveLength(2)
  switchVisit(to)
  expect(Object.keys(sessionStorage)).toHaveLength(0)
})

it.each([[judge, open], [open, judge]])('separates visits from %j to %j', (from, to) => {
  const data = browser()
  setVisit(from)
  const { roomId, screenCode, seatCodes } = ticket
  storeCoach(ticket)
  for (const invite of [screenCode, seatCodes[0]!]) storeSeat(roomId, invite, code(9))
  expect(recentCoach()?.roomId).toBe(roomId)
  expect(recentCoach(roomId)?.roomId).toBe(roomId)
  expect(seatKey(roomId, screenCode)).toBe(code(9))
  const old = { ...data }
  setVisit({})
  expect(recentCoach()).toBeNull()
  expect(recentCoach(roomId)).toBeNull()
  expect(seatKey(roomId, screenCode)).toBeNull()
  setVisit(to)
  expect({ ...data }).toEqual(old)
  expect(Object.keys(sessionStorage)).toHaveLength(1)
  expect(recentCoach()).toBeNull()
  expect(recentCoach(roomId)).toBeNull()
  expect(seatKey(roomId, screenCode)).toBeNull()
  storeCoach({ ...ticket, roomId: code(8) })
  setVisit(from)
  expect(recentCoach()?.roomId).toBe(roomId)
  expect(seatKey(roomId)).toBe(code(9))
  switchVisit(to === open ? 'open' : 'judge')
  expect(recentCoach()?.roomId).toBe(code(8))
  expect(Object.keys(data)).toHaveLength(1)
  expect(Object.keys(sessionStorage)).toHaveLength(0)
})

it('does not offer a timed ticket from before visits were recorded', () => {
  const data = browser()
  data['duck-live-coach'] = JSON.stringify({ ...ticket, madeAt: Date.now(), season: 'sample' })
  setVisit(open)
  expect(recentCoach()).toBeNull()
  expect(Object.keys(data)).toHaveLength(0)
})

it('stores only joined seat numbers without extending the coach ticket', () => {
  browser()
  setVisit(open)
  storeCoach(ticket)
  vi.advanceTimersByTime(86_399_999)
  updateTicket(ticket.roomId, [1, 5, 1, 0, 6, 2.5])
  expect(recentCoach()?.joined).toEqual([1, 5])
  updateTicket(code(9), [3])
  expect(recentCoach()?.joined).toEqual([1, 5])
  vi.advanceTimersByTime(1)
  expect(recentCoach()).toBeNull()
})

it('keeps a new code on the open page when the browser refuses to save it', () => {
  const { link, events, update } = coachLine()
  const stores = [localStorage, sessionStorage]
  const set = (use: Storage['setItem'][]) => stores.forEach((store, i) => Object.defineProperty(store, 'setItem', { value: use[i], configurable: true }))
  const put = stores.map(store => store.setItem)
  set(stores.map(() => () => { throw Error('full') }))
  link.send({ type: 'new-code', seat: 1 })
  events.message({ type: 'new-code', seat: 1, code: code(8) })
  update(null)
  expect(link.get().ticket!.seatCodes[0]).toBe(code(8))
  expect(link.get().saved).toBe(false)
  set(put)
  update(null)
  expect(recentCoach()!.seatCodes[0]).toBe(code(8))
  expect(link.get().saved).toBe(true)
})

it('retires the coach ticket only once the delete key can be read back', () => {
  const data = browser()
  setVisit(open)
  storeCoach(ticket)
  const answer = { madeUp: true, id: code(8), deleteKey: code(9) }
  vi.stubGlobal('localStorage', { ...data, getItem: (k: string) => data[k], setItem() {} })
  expect(saveDetails(ticket.roomId, answer)).toBe(false)
  vi.stubGlobal('localStorage', data)
  expect(recentCoach()?.roomId).toBe(ticket.roomId)
  expect(saveDetails(ticket.roomId, answer)).toBe(true)
  expect(recentCoach(ticket.roomId)).toBeNull()
  expect(JSON.parse(data['duck-saved-' + ticket.roomId]!)).toMatchObject(answer)
})

it.each([1, 'screen'] as const)('expires the tab copy for %s at the first deadline, even after welcome', role => {
  const data = browser()
  const { roomId, screenCode, seatCodes } = ticket
  const seatCode = role === 1 ? seatCodes[0]! : screenCode
  let events!: Heard
  const dial = (_: string, heard: Heard) => {
    events = heard
    return { send: vi.fn(), close() {} }
  }
  const link = connect({ roomId, seatCode, dial })
  const welcome = () => events.message({ type: 'welcome', role, token: code(9) })
  events.open()
  welcome()
  expect(Object.keys(sessionStorage).length).toBeGreaterThan(0)
  vi.advanceTimersByTime(86_399_999)
  events.open()
  welcome()
  vi.advanceTimersByTime(1)
  expect(Object.keys(sessionStorage)).toHaveLength(0)
  expect(Object.keys(data)).toHaveLength(0)
  link.close()
  const reload = connect({ roomId, dial })
  events.open()
  expect(reload.get().at).toBe('refused')
  reload.close()
})

it('keeps an old seat only in its original tab and only until its original deadline', () => {
  const data = browser()
  const { roomId, screenCode, seatCodes } = ticket
  const token = code(9)
  const old = { madeUp: true, season: 'sample', madeAt: Date.now() - 86_399_999, token }
  data['duck-live-seat-' + roomId + '.' + screenCode] = JSON.stringify(old)
  data['duck-live-seat-' + roomId + '.' + seatCodes[0]] = JSON.stringify({ ...old, token: code(8) })
  sessionStorage.setItem('duck-key-' + roomId + '-sample', JSON.stringify(token))
  sessionStorage.setItem('duck-code-' + roomId + '-sample', JSON.stringify(screenCode))
  setVisit(open)
  expect(seatKey(roomId)).toBe(token)
  expect(seatKey(roomId, seatCodes[0])).toBeNull()
  expect(Object.keys(data)).toHaveLength(0)
  vi.advanceTimersByTime(1)
  expect(seatKey(roomId)).toBeNull()
  expect(Object.keys(sessionStorage)).toHaveLength(0)
})

it('removes older untimed live entries but keeps practice', () => {
  const data = browser()
  const id = ticket.roomId
  data['duck-live-coach'] = JSON.stringify(ticket)
  for (const key of ['key-' + id + '-sample', 'code-' + id + '-sample', 'coach-' + id, 'joined-' + id, 'coach-abcde']) {
    sessionStorage.setItem('duck-' + key, JSON.stringify('example'))
  }
  setVisit(open)
  expect(Object.keys(data)).toHaveLength(0)
  expect(Object.keys(sessionStorage)).toEqual(['duck-coach-abcde'])
})
