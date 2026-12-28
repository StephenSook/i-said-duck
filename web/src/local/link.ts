import { seasonId } from '../source/index.ts'
// One screen's end of a room. A screen only ever takes `view` and `send`, so it cannot tell where the room lives.
// A dial can reach another tab or a live room.
import type { ClientMsg, Role, ServerMsg, View } from '@duck/contracts'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { keep, kept } from './keep.ts'
import { checkWording } from './room.ts'
import { rememberSentence, reviseSentence } from './library.ts'
import { needsOpen, planFault } from './lines.ts'
import { ourTurret } from '../us.ts'

export type Wire = { send: (msg: ClientMsg) => boolean | void; close: () => void }
export type Heard = { mismatch: (season: string) => void; open: () => void; message: (msg: ServerMsg) => void; lost: (why: 'left' | 'no-room') => void }
export type Dial = (roomId: string, heard: Heard) => Wire
export const LATE_LOCK = 'Your answer came too late. It is not in this round.'

export type LinkState = {
  mismatch: string | null
  at: 'joining' | 'open' | 'left' | 'no-room' | 'refused'
  role: Role | null
  view: View | null
  fault: string | null   // why the last message was refused, and what to do
  waiting: boolean       // something was sent and the room has not answered yet
  held: boolean          // something is kept here until the room is back
  saved: boolean         // false when this browser would not keep the key
}
export type Send = (msg: ClientMsg) => void
export type RoomLink = { get: () => LinkState; subscribe: (tell: () => void) => () => void; send: Send; close: () => void }

const JOINING: LinkState = { mismatch: null, at: 'joining', role: null, view: null, fault: null, waiting: false, held: false, saved: true }
const pageOf = (v: View | null) => (v ? `${v.phase}-${'round' in v ? v.round.id : 'now' in v ? v.now.id : ''}` : '')

export function connect({ roomId, seatCode, token, dial, remember = true }: {
  roomId: string; seatCode?: string | undefined; token?: string | undefined; dial: Dial; remember?: boolean
}): RoomLink {
  const slot = `duck-key-${roomId}-${seasonId}`
  const codeSlot = `duck-code-${roomId}-${seasonId}`
  const listeners = new Set<() => void>()
  let state = JOINING
  // The kept key is for one seat. A code for another seat asks for that seat, so it wins over the key.
  const mine = !seatCode || kept(codeSlot) === seatCode
  let key = token ?? (remember && mine ? kept<string>(slot) : null) ?? undefined
  let outbox: ClientMsg[] = []
  let sentLock: { roundId: string; retry?: Extract<ClientMsg, { type: 'lock' }> } | null = null
  let reading: Extract<ClientMsg, { type: 'coach-reading' }> | null = null
  let welcomed = false      // the next view is the greeting, not an answer
  let justRefused = false   // the view after a refusal must not wipe the reason
  const set = (change: Partial<LinkState>) => { state = { ...state, ...change }; for (const tell of listeners) tell() }

  const wire = dial(roomId, {
    mismatch(season) { set({ ...JOINING, at: 'refused', mismatch: season }) },
    open() {
      if (state.mismatch) set(JOINING)
      if (key) wire.send({ type: 'hello', token: key })
      else if (seatCode) wire.send({ type: 'hello', seatCode })
      else set({ at: 'refused', fault: 'This page has no seat yet. Type your seat code.' })
    },
    message(msg) {
      if (msg.type === 'welcome') {
        if (state.role !== null && state.role !== msg.role) {
          sentLock = null
          outbox = outbox.filter(m => m.type !== 'lock')
        }
        key = msg.token
        welcomed = true
        if (remember && seatCode) keep(codeSlot, seatCode)
        set({ role: msg.role, fault: state.role === msg.role ? state.fault : null, saved: !remember || keep(slot, msg.token) })
      } else if (msg.type === 'refused') {
        sentLock = null
        reading = null
        justRefused = true
        set({ at: state.at === 'open' ? 'open' : 'refused', fault: `${msg.why} ${msg.fix}`, waiting: false })
      } else if (msg.type === 'view') { // anything else is news this page does not know yet
        const moved = !justRefused && pageOf(msg.view) !== pageOf(state.view)
        justRefused = false
        const greeting = welcomed
        if (state.role === 'coach' && msg.view.phase === 'revealed' && (moved || reading || greeting)) {
          // Reopening an old reveal must not bring back a line the coach erased.
          const tried = 'duck-last-tried-' + roomId
          const shown = msg.view.now
          if (kept(tried) === shown.sealHash) reviseSentence(shown)
          else if (moved && rememberSentence(roomId, shown)) keep(tried, shown.sealHash)
        }
        welcomed = false
        const lock = sentLock
        // After one retry, keep the round for the reveal, even through another drop.
        sentLock = lock && msg.view.phase === 'drawing' && msg.view.round.id === lock.roundId && !msg.view.mine
          ? { roundId: lock.roundId } : null
        let fault = greeting || moved ? null : state.fault
        if (typeof state.role === 'number') {
          const slot = `duck-late-${roomId}-${seasonId}-${state.role}`
          const { view } = msg
          if (view.phase === 'revealed') {
            // The reveal settles a pending lock. Never send it after the answers are public.
            const pending = lock ?? outbox.find(m => m.type === 'lock')
            outbox = outbox.filter(m => m.type !== 'lock')
            if ((pending?.roundId === view.now.id || kept(slot) === view.now.id) &&
                !view.now.answers.some(a => a.seat === state.role)) {
              keep(slot, view.now.id)
              fault = LATE_LOCK
            }
          } else if (view.phase === 'finished') {
            // This view does not name its round. An arrow that never left this phone is not in it.
            if (outbox.some(m => m.type === 'lock')) keep(slot, 'finished')
            outbox = outbox.filter(m => m.type !== 'lock')
            if (kept(slot) === 'finished' || ('roundId' in view && view.roundId && kept(slot) === view.roundId)) fault = LATE_LOCK
          } else if (moved) keep(slot, null)
        }
        if (reading) {
          const now = msg.view.phase === 'revealed' ? msg.view.now : null
          if (now?.id !== reading.roundId || JSON.stringify(now.coachReading ?? null) === JSON.stringify(reading.coachReading)) reading = null
          else if (greeting) {
            reading = null
            fault = 'The room did not save that change. Try again.'
          }
        }
        set({ view: msg.view, waiting: !!reading, fault, ...(greeting ? { at: 'open' } : {}) })
        if (!greeting) return
        // Only the greeting tells us whether the last send reached the room. Retry once.
        if (sentLock && lock?.retry) {
          if (wire.send(lock.retry) === false) sentLock = lock
          else set({ waiting: true })
        }
        const late = outbox
        outbox = []
        for (const pending of late) send(pending)
        set({ held: outbox.length > 0 })
      }
    },
    lost(why) { welcomed = false; set({ at: why, waiting: !!reading && why === 'left', fault: state.fault === LATE_LOCK ? LATE_LOCK : null }) },
  })

  /** The form keeps a correction for retry. Other messages wait in the outbox while the room is away. */
  function send(msg: ClientMsg) {
    if (reading) return
    if (msg.type === 'coach-reading') {
      if (state.role !== 'coach' || state.view?.phase !== 'revealed' || state.view.now.id !== msg.roundId || state.waiting) return
      if (Array.isArray(msg.coachReading)) msg = { ...msg, coachReading: msg.coachReading.toSorted() }
      reading = msg
      if (state.at !== 'open' || wire.send(msg) === false) return set({ waiting: true, fault: 'Waiting for the room to come back.' })
      return set({ waiting: true, fault: null })
    }
    if (msg.type === 'finish' && !msg.leftOpen && state.role === 'coach' && state.view?.phase === 'revealed' && state.view.now.habit.id !== ourTurret) {
      const reason = needsOpen(msg, state.view.now)
      if (reason) return set({ fault: reason })
      const fault = planFault(msg, state.view.now)
      if (fault) return set({ fault: `${fault.why} ${fault.fix}` })
    }
    if (msg.type === 'seal') {
      const fault = checkWording(msg.wording.trim())?.refused
      if (fault) return set({ fault: `${fault.why} ${fault.fix}` })
    }
    if (msg.type === 'lock') sentLock = null
    if (state.at !== 'open' || wire.send(msg) === false) {
      outbox = [...outbox.filter((m) => m.type !== msg.type), msg]
      return set({ held: true, fault: null })
    }
    if (msg.type === 'lock' && typeof state.role === 'number') sentLock = { roundId: msg.roundId, retry: msg }
    set({ waiting: true, fault: null })
  }
  return {
    get: () => state, send,
    subscribe(tell) { listeners.add(tell); return () => { listeners.delete(tell) } },
    close() { listeners.clear(); wire.close() },
  }
}

/** Joins when `make` changes, and leaves when the page goes. Pass null to stay out. */
export function useLink(make: (() => RoomLink) | null): LinkState & { send: Send } {
  const [held, setHeld] = useState<{ make: () => RoomLink; link: RoomLink } | null>(null)
  // While the page moves to another room, the old room's view must not show under the new name.
  const link = held && held.make === make ? held.link : null
  useEffect(() => {
    if (!make) return
    const mine = make()
    setHeld({ make, link: mine })
    return () => { mine.close(); setHeld(null) }
  }, [make])
  const state = useSyncExternalStore(
    useCallback((tell: () => void) => link?.subscribe(tell) ?? (() => {}), [link]),
    () => link?.get() ?? JOINING,
  )
  return { ...state, send: useCallback((msg: ClientMsg) => link?.send(msg), [link]) }
}
