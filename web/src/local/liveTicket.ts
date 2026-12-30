import type { RoomCreated, Seat } from '@duck/contracts'
import { forgetMatching, keep, kept, keptKeys } from './keep.ts'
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
type Visit = 'judge' | 'open'
type Saved = { madeAt: number; season: string; visit: Visit }
type Coach = RoomCreated & Saved & { joined?: Seat[] }
type Player = Saved & { invite: string; token: string }
let visit: Visit | null = null
const tabSeat = (room: string) => 'duck-live-tab-' + room

function fresh(row: Saved | null): row is Saved {
  if (!row || !Number.isFinite(row.madeAt) || (row.visit !== 'open' && row.visit !== 'judge')) return false
  const age = Date.now() - row.madeAt
  return age >= 0 && age < day
}

function read<T extends Saved>(name: string, tab = false, entering = false) {
  try {
    const text = tab ? null : localStorage.getItem(name)
    if (!tab && text === null) return null
    let row: T | null = null
    try { row = tab ? kept<T>(name) : JSON.parse(text!) } catch { /* Remove damaged keys too. */ }
    if (fresh(row) && !(entering && visit && row.visit !== visit)) return row
    if (tab) keep(name, null)
    else localStorage.removeItem(name)
  } catch { /* Storage is off. */ }
  return null
}

const listeners = new Set<() => void>()
export function watchTickets(check: () => void) {
  listeners.add(check)
  return () => { listeners.delete(check) }
}

let expiry: ReturnType<typeof setTimeout> | undefined
function expire(entering = false) {
  clearTimeout(expiry)
  let next = Infinity
  function check(name: string, tab: boolean) {
    if (!name.startsWith('duck-live-')) return
    const row = read(name, tab, entering)
    if (row) next = Math.min(next, row.madeAt + day)
  }
  for (const name of keptKeys()) check(name, true)
  try { for (const name of Object.keys(localStorage)) check(name, false) } catch { /* Tab only. */ }
  if (next < Infinity) expiry = setTimeout(expire, Math.max(1, next - Date.now()))
  for (const checkOffer of listeners) checkOffer()
}

// Only /solo/now can tell the page which visit it is. A failed request returns {}.
export function setVisit(now?: { address?: string | null; judge?: boolean }) {
  visit = null
  const address = now?.address
  if (address === null || typeof address === 'string' && /^\/solo\/[\w-]{1,64}\/$/.test(address)) {
    if (now?.judge === true && address) visit = 'judge'
    if (now?.judge === undefined || now.judge === false) visit = 'open'
  }
  forgetMatching(/^duck-(?:(?:key|code)-[\w-]{22}-|(?:coach|joined)-[\w-]{22}$)/)
  expire(true)
}

export function switchVisit(to: Visit) {
  visit = to
  expire(true)
  // Tell other open tabs to discard their own copies before the cookie changes hands.
  try {
    localStorage.setItem('duck-switch', to)
    localStorage.removeItem('duck-switch')
  } catch { /* No shared storage. */ }
}

if (globalThis.window) {
  setVisit(await window.duckNow)
  window.addEventListener('storage', event => {
    if (event.key === coach) return expire()
    if (event.key !== 'duck-switch' || !event.newValue || event.newValue === visit) return
    visit = null
    forgetMatching(/^duck-live-/)
    expire()
  })
}

function store(slot: string, row: Saved) {
  try {
    localStorage.setItem(slot, JSON.stringify(row))
    return true
  } catch { return false }
}

function writeCoach(row: Coach) {
  const shared = store(coach, row)
  const tab = keep(coach, shared ? null : row)
  if (!shared && !tab) keep(coach, null)
  expire()
  return shared || tab
}

export function storeCoach({ roomId, coachToken, screenCode, seatCodes }: RoomCreated) {
  if (!visit || roomKind(roomId) !== 'live') return false
  return writeCoach({ roomId, coachToken, screenCode, seatCodes, season: roomSeason(roomId), madeAt: Date.now(), visit })
}

const seats = (values: number[]) => [...new Set(values.filter((n): n is Seat => Number.isInteger(n) && n >= 1 && n <= 5))]

export function recentCoach(roomId?: string | null) {
  const row = read<Coach>(coach, true) ?? read<Coach>(coach)
  if (!row || row.visit !== visit || !isTicket(row) || (roomId && row.roomId !== roomId) || row.season !== roomSeason(row.roomId)) return null
  return { ...row, joined: Array.isArray(row.joined) ? seats(row.joined) : [] }
}

export function rememberJoined(roomId: string, joined: number[]) {
  const row = recentCoach(roomId)
  return !!row && writeCoach({ ...row, joined: seats([...row.joined, ...joined]) })
}

export function forgetCoach(roomId: string) {
  if (kept<RoomCreated>(coach)?.roomId === roomId) keep(coach, null)
  if (read<Coach>(coach)?.roomId !== roomId) return
  try { localStorage.removeItem(coach) } catch { /* Storage was turned off. */ }
}

function player(roomId: string, invite?: string) {
  if (!visit || roomKind(roomId) !== 'live' || (invite !== undefined && !code(invite))) return null
  const tab = read<Player>(tabSeat(roomId), true)
  const row = invite ? read<Player>(seat(roomId, invite)) ?? tab : tab
  return row && row.visit === visit && row.season === roomSeason(roomId) && code(row.token) &&
    code(row.invite) && (!invite || row.invite === invite) ? row : null
}

export function seatKey(roomId: string, invite?: string) {
  return player(roomId, invite)?.token ?? null
}

export function storeSeat(roomId: string, invite: string, token: string) {
  if (!visit || roomKind(roomId) !== 'live' || !code(invite) || !code(token)) return false
  const old = player(roomId, invite)
  const row = { invite, token, season: roomSeason(roomId), madeAt: old?.madeAt ?? Date.now(), visit }
  const shared = store(seat(roomId, invite), row)
  const tab = keep(tabSeat(roomId), row)
  if (!tab) keep(tabSeat(roomId), null)
  expire()
  return shared || tab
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
