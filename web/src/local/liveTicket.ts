import type { RoomCreated } from '@duck/contracts'
import { keep, kept } from './keep.ts'
import { roomKind, roomSeason } from './roomKind.ts'

const code = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{22}$/.test(value)

function isTicket(body: unknown): body is RoomCreated {
  if (!body || typeof body !== 'object') return false
  const { roomId, coachToken, screenCode, seatCodes } = body as Partial<RoomCreated>
  return typeof roomId === 'string' && roomKind(roomId) === 'live' &&
    code(coachToken) && code(screenCode) && Array.isArray(seatCodes) &&
    seatCodes.length === 5 && seatCodes.every(code) &&
    new Set([coachToken, screenCode, ...seatCodes]).size === 7
}

const coach = 'duck-live-coach'
const seat = (room: string, invite: string) => `duck-live-seat-${room}.${invite}`
const day = 24 * 60 * 60 * 1000
type Saved = { madeAt: number; season: string }

function fresh(row: Saved | null): row is Saved {
  if (!row || !Number.isFinite(row.madeAt)) return false
  const age = Date.now() - row.madeAt
  return age >= 0 && age < day
}

function read<T>(slot: string): T & Saved | null {
  try {
    const text = localStorage.getItem(slot)
    if (!text) return null
    const row = JSON.parse(text)
    if (fresh(row)) return row as T & Saved
    localStorage.removeItem(slot)
  } catch { /* Tab storage still works if this store is unavailable. */ }
  return null
}

// A closed browser cannot run a timer. Check all old seats again on the next visit.
let expiry: ReturnType<typeof setTimeout> | undefined
function expire() {
  clearTimeout(expiry)
  let next = Infinity
  const tab = kept<Saved>(coach)
  if (fresh(tab)) next = tab.madeAt + day
  else if (tab) keep(coach, null)
  try {
    for (const name of Object.keys(localStorage)) {
      if (name !== coach && !name.startsWith('duck-live-seat-')) continue
      const row = read(name)
      if (row) next = Math.min(next, row.madeAt + day)
    }
  } catch { /* Only the tab copy needs a timer. */ }
  if (next < Infinity) expiry = setTimeout(expire, Math.max(1, next - Date.now()))
}
if (globalThis.window) expire()

function store(slot: string, fields: Saved) {
  try {
    localStorage.setItem(slot, JSON.stringify(fields))
    return true
  } catch { return false }
  finally { expire() }
}

export function storeCoach({ roomId, coachToken, screenCode, seatCodes }: RoomCreated) {
  if (roomKind(roomId) !== 'live') return false
  const row = { roomId, coachToken, screenCode, seatCodes, season: roomSeason(roomId), madeAt: Date.now() }
  const tab = keep(coach, row)
  return store(coach, row) || tab
}

export function recentCoach(roomId?: string | null) {
  const shared = read<RoomCreated>(coach)
  const row = roomId && shared?.roomId !== roomId ? kept<RoomCreated & Saved>(coach) : shared
  return fresh(row) && isTicket(row) && (!roomId || row.roomId === roomId) && row.season === roomSeason(row.roomId) ? row : null
}

export function forgetCoach(roomId: string) {
  if (kept<RoomCreated>(coach)?.roomId === roomId) keep(coach, null)
  if (recentCoach()?.roomId !== roomId) return
  try { localStorage.removeItem(coach) } catch { /* Storage was turned off. */ }
}

export function seatKey(roomId: string, invite: string) {
  if (roomKind(roomId) !== 'live' || !code(invite)) return null
  const row = read<{ token: string }>(seat(roomId, invite))
  return row?.season === roomSeason(roomId) && code(row.token) ? row.token : null
}

export function storeSeat(roomId: string, invite: string, token: string) {
  if (roomKind(roomId) !== 'live' || !code(invite) || !code(token)) return false
  const row = { token, season: roomSeason(roomId), madeAt: Date.now() }
  return seatKey(roomId, invite) === token || store(seat(roomId, invite), row)
}

/** Bound the wait for headers and for the body. A static host may serve HTML at this path. */
export async function requestLiveTicket(cancel: AbortSignal, madeUp = false): Promise<RoomCreated | null> {
  const request = new AbortController()
  const stop = () => request.abort()
  const timer = setTimeout(stop, 3000)
  cancel.addEventListener('abort', stop, { once: true })
  if (cancel.aborted) stop()
  try {
    const response = await fetch('/api/rooms' + (madeUp ? '?made-up' : ''), { method: 'POST', signal: request.signal })
    if (response.status !== 201) return null
    const body: unknown = await response.json()
    return isTicket(body) ? body : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    cancel.removeEventListener('abort', stop)
  }
}
