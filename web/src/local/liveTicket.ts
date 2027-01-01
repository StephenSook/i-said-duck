import { useEffect, useState } from 'react'
import type { ClientMsg, RoomCreated, Seat, ServerMsg, View } from '@duck/contracts'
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
const tabCoach = (room: string) => coach + '-unknown-' + room
const seat = (room: string, invite: string) => `duck-live-seat-${room}.${invite}`
const day = 24 * 60 * 60 * 1000
type Visit = 'judge' | 'open'
type Kind = Visit | 'unknown'
type Saved = { madeAt: number; season: string; visit: Kind }
export type CoachTicket = RoomCreated & { joined?: Seat[]; invites?: Partial<Record<Seat, 'new' | 'missing'>> }
type Coach = CoachTicket & Saved
type Player = Saved & { invite: string; token: string }
let visit: Kind = 'unknown'
let checking: Promise<void> | undefined
const tabSeat = (room: string) => 'duck-live-tab-' + room

function fresh(row: Saved | null): row is Saved {
  if (!row || !Number.isFinite(row.madeAt) || (row.visit !== 'open' && row.visit !== 'judge' && row.visit !== 'unknown')) return false
  const age = Date.now() - row.madeAt
  return age >= 0 && age < day
}

function read<T extends Saved>(name: string, tab = false, entering?: Visit) {
  try {
    const text = tab ? null : localStorage.getItem(name)
    if (!tab && text === null) return null
    let row: T | null = null
    try { row = tab ? kept<T>(name) : JSON.parse(text!) } catch { /* Remove damaged keys too. */ }
    if (fresh(row) && (!entering || row.visit === entering)) return row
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
function expire(entering?: Visit) {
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

// Only the old tab has both halves. Its shared copy supplies the original deadline.
function keepOldSeat(name: string) {
  const room = /^duck-key-([\w-]{22})-/.exec(name)?.[1]
  if (!room || name !== 'duck-key-' + room + '-' + roomSeason(room)) return
  const token = kept(name)
  const invite = kept(name.replace('duck-key-', 'duck-code-'))
  if (!code(token) || !code(invite)) return
  try {
    const old = JSON.parse(localStorage.getItem(seat(room, invite)) ?? 'null')
    if (old?.token !== token || old.visit !== undefined || old.season !== roomSeason(room)) return
    keep(slot(tabSeat(room), 'unknown'), { token, invite, season: old.season, madeAt: old.madeAt, visit: 'unknown' })
  } catch { /* No date to check. */ }
}

// Only /solo/now can tell the page which visit it is. A failed request returns {}.
export function setVisit(now?: { address?: string | null; judge?: boolean }) {
  checking = undefined
  visit = 'unknown'
  const address = now?.address
  if (address === null || typeof address === 'string' && /^\/solo\/[\w-]{1,64}\/$/.test(address)) {
    if (now?.judge === true && address) visit = 'judge'
    if (now?.judge === undefined || now.judge === false) visit = 'open'
  }
  for (const name of keptKeys()) keepOldSeat(name)
  forgetMatching(/^duck-(?:(?:key|code)-[\w-]{22}-|(?:coach|joined)-[\w-]{22}$)/)
  expire()
}

// Share the retry across mounts. Ignore an answer from before a change of visit.
export function retryVisit() {
  if (visit !== 'unknown') return
  if (!checking) {
    const pending = fetch('/solo/now', { cache: 'no-store', signal: AbortSignal.timeout(1500) })
      .then(reply => reply.ok ? reply.json() : {})
      .catch(() => ({}))
      .then(now => {
        if (checking !== pending) return
        setVisit(now)
        if (globalThis.window) window.duckNow = Promise.resolve(now ?? {})
      })
    checking = pending
  }
  return checking
}

export function useVisitReady(entry: object | string | null) {
  const [checked, setChecked] = useState(() => visit === 'unknown' ? null : entry)
  useEffect(() => {
    if (!entry || entry === checked) return
    let active = true
    void Promise.resolve(retryVisit()).then(() => { if (active) setChecked(entry) })
    return () => { active = false }
  }, [entry, checked])
  return visit !== 'unknown' || checked === entry
}

export function switchVisit(to: Visit) {
  checking = undefined
  visit = to
  expire(to)
  // Other open tabs must discard their copies of the previous visit too.
  try {
    localStorage.setItem('duck-switch', to)
    localStorage.removeItem('duck-switch')
  } catch { /* No shared storage. */ }
}

if (globalThis.window) {
  setVisit(await window.duckNow)
  window.addEventListener('storage', event => {
    if (event.key?.startsWith(coach)) return expire()
    const to = event.newValue
    if (event.key !== 'duck-switch' || (to !== 'judge' && to !== 'open')) return
    checking = undefined
    visit = 'unknown'
    expire(to)
  })
}

function store(slot: string, row: Saved) {
  try {
    localStorage.setItem(slot, JSON.stringify(row))
    return true
  } catch { return false }
}

// A missing address can hide a judge room. Give new keys a separate slot in that case.
function slot(name: string, kind: Kind, tab = false) {
  const separate = name + '-' + kind
  if (kind === 'unknown' || read(separate, tab)) return separate
  const row = read(name, tab)
  return row && row.visit !== kind ? separate : name
}

function writeCoach(row: Coach) {
  const shared = row.visit !== 'unknown' && store(slot(coach, row.visit), row)
  const name = row.visit === 'unknown' ? tabCoach(row.roomId) : slot(coach, row.visit, true)
  const tab = keep(name, shared ? null : row)
  if (!shared && !tab) keep(name, null)
  expire()
  return shared || tab
}

export function storeCoach({ roomId, coachToken, screenCode, seatCodes }: RoomCreated) {
  if (roomKind(roomId) !== 'live') return false
  return writeCoach({ roomId, coachToken, screenCode, seatCodes, season: roomSeason(roomId), madeAt: Date.now(), visit })
}

const seats = (values: number[]) => [...new Set(values.filter((n): n is Seat => Number.isInteger(n) && n >= 1 && n <= 5))]

export function recentCoach(roomId?: string | null) {
  // An unclassified ticket works only at its own address in this tab.
  let row = roomId ? read<Coach>(tabCoach(roomId), true) : null
  if (!row || row.visit !== 'unknown' || row.roomId !== roomId) {
    if (visit === 'unknown') return null
    row = read<Coach>(slot(coach, visit, true), true) ?? read<Coach>(slot(coach, visit))
    if (row?.visit !== visit) return null
  }
  if (!isTicket(row) || (roomId && row.roomId !== roomId) || row.season !== roomSeason(row.roomId)) return null
  return { ...row, joined: Array.isArray(row.joined) ? seats(row.joined) : [] }
}

// Only the requesting line gets the new code. A null lobby code alone cannot restore an invite.
export function updateTicket(roomId: string,
  event: number[] | Extract<View, { phase: 'lobby' }> | Extract<ClientMsg | ServerMsg, { type: 'new-code' }>, current?: CoachTicket, unsaved = false) {
  const row = recentCoach(roomId)
  // After a refused save the page knows more than the browser kept.
  const ticket = unsaved ? current : row ?? current
  if (!ticket || ticket.roomId !== roomId) return
  const invites = { ...ticket.invites }
  let joined = ticket.joined ?? []
  let seatCodes = ticket.seatCodes
  if (Array.isArray(event)) joined = seats(event)
  else if ('phase' in event) {
    joined = event.seats.filter(s => s.joined).map(s => s.seat)
    for (const { seat, code } of event.seats) {
      if (code) delete invites[seat]
      else if (invites[seat] !== 'new') invites[seat] = 'missing'
    }
  } else if ('code' in event) {
    joined = joined.filter(n => n !== event.seat)
    seatCodes = seatCodes.with(event.seat - 1, event.code)
    invites[event.seat] = 'new'
  } else {
    // The line may drop after the room has retired this invite.
    invites[event.seat] = 'missing'
  }
  for (const seat of joined) invites[seat] = 'missing'
  const next = { ...ticket, joined, seatCodes, invites }
  if (!isTicket(next)) return
  const saved = !!row && (JSON.stringify(next) === JSON.stringify(row) || writeCoach({ ...row, joined, seatCodes, invites }))
  return { ticket: next, saved }
}

export function forgetCoach(roomId: string) {
  for (const name of [coach, coach + '-open', coach + '-judge', tabCoach(roomId)]) {
    if (kept<RoomCreated>(name)?.roomId === roomId) keep(name, null)
    if (read<Coach>(name)?.roomId === roomId) {
      try { localStorage.removeItem(name) } catch { /* Storage was turned off. */ }
    }
  }
}

function player(roomId: string, invite?: string) {
  if (roomKind(roomId) !== 'live' || (invite !== undefined && !code(invite))) return null
  const name = tabSeat(roomId)
  const tab = read<Player>(slot(name, visit, true), true)
  const shared = invite && visit !== 'unknown' && read<Player>(slot(seat(roomId, invite), visit))
  const row = shared || tab || read<Player>(slot(name, 'unknown'), true)
  return row && (row.visit === visit || row.visit === 'unknown') && row.season === roomSeason(roomId) && code(row.token) &&
    code(row.invite) && (!invite || row.invite === invite) ? row : null
}

export function seatKey(roomId: string, invite?: string) {
  return player(roomId, invite)?.token ?? null
}

export function storeSeat(roomId: string, invite: string, token: string) {
  return saveSeat(roomId, invite, token).saved
}

export function saveSeat(roomId: string, invite: string, token: string) {
  if (roomKind(roomId) !== 'live' || !code(invite) || !code(token)) return { saved: false, shared: false }
  const old = player(roomId, invite)
  const row = { invite, token, season: roomSeason(roomId), madeAt: old?.madeAt ?? Date.now(), visit: old?.visit ?? visit }
  // The shared copy needs the original invite. Only this tab can reload the clean address.
  const shared = row.visit !== 'unknown' && store(slot(seat(roomId, invite), row.visit), row)
  const name = slot(tabSeat(roomId), row.visit, true)
  const tab = keep(name, row)
  if (!tab) keep(name, null)
  expire()
  return { saved: tab, shared }
}

/** Bound the wait for headers and for the body. A static host may serve HTML at this path. `onLimit` runs when the server allows no more new rooms for now. */
export async function requestLiveTicket(cancel: AbortSignal, madeUp = false, onLimit?: () => void): Promise<RoomCreated | null> {
  const request = new AbortController()
  const stop = () => request.abort()
  // Long enough for a slow line and a slow database. Nobody else can join the practice room that opens after this.
  const timer = setTimeout(stop, 8000)
  cancel.addEventListener('abort', stop, { once: true })
  if (cancel.aborted) stop()
  try {
    const response = await fetch('/api/rooms' + (madeUp ? '?made-up' : ''), { method: 'POST', signal: request.signal })
    if (response.status === 429) onLimit?.()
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
