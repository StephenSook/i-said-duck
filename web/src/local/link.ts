import { roomKind, roomSeason } from './roomKind.ts'
import { seatKey, storeSeat, updateTicket, type CoachTicket } from './liveTicket.ts'
// One screen's end of a room. A screen only ever takes `view` and `send`, so it cannot tell where the room lives.
// A dial can reach another tab or a live room.
import type { ClientMsg, Role, Seat, ServerMsg, View } from '@duck/contracts'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { keep, kept } from './keep.ts'
import { drawingBegan, pageTime } from './clock.ts'
import { rememberSeal } from './seal.ts'
import { feelCounted } from './feel.ts'
import { checkWording, REVEAL_AFTER } from './room.ts'
import { rememberSentence, reviseSentence } from './library.ts'
import { needsOpen, planFault } from './lines.ts'
import { ourTurret } from '../us.ts'

export type Wire = { send: (msg: ClientMsg) => boolean | void; close: () => void }
export type Heard = { mismatch: (season: string) => void; open: () => void; message: (msg: ServerMsg) => void; lost: (why: 'left' | 'no-room', clear?: boolean, matchEnded?: boolean) => void }
export type Dial = (roomId: string, heard: Heard) => Wire
export const LATE_LOCK = 'Your answer came too late. It is not in this round.'
export const OTHER_LOCK = 'The room kept a different arrow for this seat.'
export const ELSEWHERE = 'Another tab sent the arrow that counts for this seat.'
export const LATE_REASON = 'Your word came too late. It was not counted.'
const OTHER_REASON = 'This seat already sent a word. The room kept that answer.'
const MISSED_GUESS = 'The room moved on before your guess was sent.'
export const UNSURE_LOCK = 'We could not confirm your arrow. Ask the coach if it counted.'
const CHANGED = 'The reading changed. Check it again.'
const notices = [ELSEWHERE, LATE_LOCK, OTHER_LOCK, UNSURE_LOCK, LATE_REASON, OTHER_REASON, MISSED_GUESS]
export const playerNotice = (fault: string | null) => fault && notices.includes(fault) ? fault : null

export type LinkState = {
  ticket?: CoachTicket
  pendingCode?: Seat
  matchEnded?: boolean
  advancedFrom?: string | undefined
  mismatch: string | null
  at: 'joining' | 'open' | 'left' | 'no-room' | 'refused'
  role: Role | null
  view: View | null
  fault: string | null   // why the last message was refused, and what to do
  waiting: boolean       // something was sent and the room has not answered yet
  held: boolean          // something is kept here until the room is back
  editWords?: (() => void) | undefined
  editLock?: (() => void) | undefined
  saved: boolean         // false when this browser would not keep the key
}
export type Send = (msg: ClientMsg) => void
export type RoomLink = { get: () => LinkState; subscribe: (tell: () => void) => () => void; send: Send; close: () => void }

const JOINING: LinkState = { mismatch: null, at: 'joining', role: null, view: null, fault: null, waiting: false, held: false, saved: true }
const pageOf = (v: View | null) => (v ? `${v.phase}-${'round' in v ? v.round.id : 'now' in v ? v.now.id : ''}` : '')
type Arrow = Extract<ClientMsg, { type: 'lock' }>['draft']
const arrowOf = ({ path, hold, leaveAt, stamp, endLevel }: Arrow) => [!!hold, ...path.flatMap(p => [p.x, p.y]), leaveAt, stamp?.ability, stamp?.at, endLevel].join()

export function writingKey(view: Extract<View, { phase: 'writing' }>) {
  return JSON.stringify([view.roundId, view.habit.id, view.scene.id])
}

function decisionFor(view: View | null) {
  if (view?.phase === 'revealed') return JSON.stringify([view.now.id, view.now.coachReading])
  if (view?.phase === 'writing') return JSON.stringify([writingKey(view), view.before?.coachReading])
  return pageOf(view)
}

export function connect({ roomId, seatCode, token, dial, ticket, remember = true }: {
  roomId: string; seatCode?: string | undefined; token?: string | undefined; dial: Dial; ticket?: CoachTicket; remember?: boolean
}): RoomLink {
  const seasonId = roomSeason(roomId)
  const slot = `duck-key-${roomId}-${seasonId}`
  const codeSlot = `duck-code-${roomId}-${seasonId}`
  const listeners = new Set<() => void>()
  let state = JOINING
  // The kept key is for one seat. A code for another seat asks for that seat, so it wins over the key.
  const live = roomKind(roomId) === 'live'
  const mine = !live && (!seatCode || kept(codeSlot) === seatCode)
  let key = token ?? (remember && live ? seatKey(roomId, seatCode) : null)
    ?? (remember && mine ? kept<string>(slot) : null) ?? undefined
  let pending: ClientMsg | null = null
  let rewrite: Extract<ClientMsg, { type: 'seal' }> | null = null
  let lockSlot = ''
  let retry: Extract<ClientMsg, { type: 'lock' }> | null = null
  let basis = ''
  let reading: Extract<ClientMsg, { type: 'coach-reading' }> | null = null
  let welcomed = false      // the next view is the greeting, not an answer
  // Another person's news may come first. The coach waits for the view that answers her own message.
  let until: ((view: View) => boolean) | null = null
  let justRefused = false   // the view after a refusal must not wipe the reason
  let reveal: Extract<ClientMsg, { type: 'reveal' }> | null = null
  let retryUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function stopReveal() {
    clearTimeout(timer)
    reveal = null
    retryUntil = 0
  }
  const set = (change: Partial<LinkState>) => { state = { ...state, ...change }; for (const tell of listeners) tell() }

  const seats = (event: Parameters<typeof updateTicket>[1]) => updateTicket(roomId, event, state.ticket ?? ticket, !!state.ticket && !state.saved)

  const wire = dial(roomId, {
    mismatch(season) { set({ ...JOINING, at: 'refused', mismatch: season }) },
    open() {
      if (state.mismatch) set(JOINING)
      if (key) wire.send({ type: 'hello', token: key })
      else if (seatCode) wire.send({ type: 'hello', seatCode })
      else set({ at: 'refused', fault: 'This page has no seat yet. Type your seat code.' })
    },
    message(msg) {
      if (msg.type === 'new-code') {
        if (state.role !== 'coach' || state.pendingCode !== msg.seat) return
        set({ ...seats(msg), pendingCode: undefined, waiting: false })
      } else if (msg.type === 'welcome') {
        if (state.role !== null && state.role !== msg.role) {
          retry = null
          reading = null
          pending = null
        }
        lockSlot = typeof msg.role === 'number' ? `duck-late-${roomId}-${seasonId}-${msg.role}` : ''
        key = msg.token
        welcomed = true
        if (remember && !live && seatCode) keep(codeSlot, seatCode)
        const saved = !remember || (live
          ? state.role !== null || !seatCode ? state.saved : msg.role !== 'coach' && storeSeat(roomId, seatCode, msg.token)
          : keep(slot, msg.token))
        set({ role: msg.role, pendingCode: undefined, fault: state.role === msg.role ? state.fault : null, saved })
      } else if (msg.type === 'refused') {
        if (live && msg.field === 'time' && reveal && state.at === 'open' && state.view?.phase === 'coach-waiting'
          && state.view.round.id === reveal.roundId && pageTime() < retryUntil) {
          clearTimeout(timer)
          timer = setTimeout(() => {
            if (reveal && state.at === 'open') send(reveal)
          }, 2000)
          return set({ waiting: true, fault: "Players still have time. We'll try again in 2 seconds." })
        }
        stopReveal()
        if (lockSlot && state.view?.phase === 'drawing') keep(lockSlot, null)
        retry = null
        reading = null
        rewrite = until = null
        justRefused = true
        set({ at: state.at === 'open' ? 'open' : 'refused', fault: `${msg.why} ${msg.fix}`, waiting: false, pendingCode: undefined, advancedFrom: undefined })
      } else if (msg.type === 'view') { // anything else is news this page does not know yet
        const page = msg.view
        if (reveal && (page.phase !== 'coach-waiting' || page.round.id !== reveal.roundId)) stopReveal()
        if (live && page.phase === 'coach-waiting' && state.view && pageOf(state.view) !== pageOf(page))
          drawingBegan(roomId, page.round)
        if (page.phase === 'drawing' || page.phase === 'guessing' || page.phase === 'coach-waiting')
          rememberSeal(roomId, page.round)
        let view = page.phase === 'revealed' ? { ...page, now: feelCounted(page.now),
          before: page.before && feelCounted(page.before), control: page.control && feelCounted(page.control) }
          : page.phase === 'writing' && page.before ? { ...page, before: feelCounted(page.before) } : page
        // A reconnect can miss a whole round. Only attach a card to a reveal we just saw.
        if (!welcomed && view.phase === 'finished' && !('roundId' in view) && state.view?.phase === 'revealed') {
          view = Object.assign({ roundId: state.view.now.id }, view)
        }
        const moved = !justRefused && pageOf(view) !== pageOf(state.view)
        justRefused = false
        const greeting = welcomed
        if (state.role === 'coach' && decisionFor(view) !== decisionFor(state.view)) {
          // The coach may have changed an older round while this tab was away.
          if ('before' in view && view.before) reviseSentence(view.before)
          if ('control' in view && view.control) reviseSentence(view.control)
          if (view.phase === 'revealed') {
            // Reopening an old reveal must not bring back a line the coach erased.
            const tried = 'duck-last-tried-' + roomId
            const shown = view.now
            if (kept(tried) === shown.sealHash) reviseSentence(shown)
            else if (moved && rememberSentence(roomId, shown)) keep(tried, shown.sealHash)
          }
        }
        welcomed = false
        const lock = retry
        retry = null
        let fault = moved ? null : greeting ? playerNotice(state.fault) : state.fault
        if (lockSlot) {
          // A text is a round this arrow surely missed. Anything else waits until the room shows what became of it.
          const saved = kept<string | { roundId: string; arrow?: string; other?: true }>(lockSlot)
          const roundId = typeof saved === 'string' ? saved : saved?.roundId
          const same = roundId === (view.phase === 'drawing' || view.phase === 'guessing' ? view.round.id : view.phase === 'revealed' ? view.now.id : null)
          const mine = view.phase === 'drawing' ? view.mine : view.phase === 'revealed' ? view.now.answers.find(a => a.seat === state.role) : null
          if (mine && !same && view.phase === 'drawing' && !(state.view?.phase === 'drawing' && state.view.mine)) {
            const pad = kept<{ hold: boolean; path: unknown[] }>(`duck-draft-${roomId}-${view.round.id}-${state.role}-${seasonId}`)
            if (pad?.hold || pad?.path?.length) fault = ELSEWHERE
          }
          // Guessing hides the arrow. Only an unsent lock tells us another tab sent it.
          if (pending?.type === 'lock' && (mine || ['guessing', 'revealed', 'finished'].includes(view.phase))) {
            if (view.phase === 'guessing' && same) fault = ELSEWHERE
            pending = null
          }
          if (view.phase === 'finished') {
            // The last line does not name its round.
            if (typeof saved === 'object' && saved) fault = saved.other ? OTHER_LOCK : UNSURE_LOCK
            else if (saved && 'roundId' in view && saved === view.roundId) fault = LATE_LOCK
          } else if (same && mine) {
            const other = typeof saved === 'object' && saved?.arrow && saved.arrow !== arrowOf(mine)
            if (other) fault = OTHER_LOCK
            keep(lockSlot, other ? { ...saved, other } : null)
          } else if (same && view.phase === 'revealed') {
            keep(lockSlot, roundId)
            fault = LATE_LOCK
          } else if (saved && !same) keep(lockSlot, null)
        }
        if (pending?.type === 'reason' && !(view.phase === 'drawing' && !view.myReason && view.round.id === pending.roundId)) {
          const answered = view.phase === 'revealed' ? view.now.id === pending.roundId && view.now.reasons.some(r => r.seat === state.role)
            : (view.phase === 'guessing' || view.phase === 'drawing') && view.round.id === pending.roundId
          fault = answered ? OTHER_REASON : LATE_REASON
          pending = null
        }
        if ((pending?.type === 'guess' || pending?.type === 'skip-guess') &&
          !(view.phase === 'guessing' && !view.myGuess && view.round.id === pending.roundId)) {
          if (pending.type === 'guess') fault = MISSED_GUESS
          pending = null
        }
        if (greeting && state.role === 'coach' && pending && basis !== decisionFor(view)) {
          pending = null
          fault = CHANGED
        }
        if (reading) {
          const now = view.phase === 'revealed' ? view.now : null
          if (now?.id !== reading.roundId || JSON.stringify(now.coachReading ?? null) === JSON.stringify(reading.coachReading)) reading = null
          else if (greeting) {
            reading = null
            fault = basis !== decisionFor(view) ? CHANGED : 'The room did not save that change. Try again.'
          }
        }
        if (greeting || until?.(view)) until = null
        const words = rewrite
        if (!until) rewrite = null
        const advancedFrom = until || view.phase === 'writing' && view.before ? state.advancedFrom : undefined
        const list = view.phase === 'lobby' ? view : view.phase === 'writing' ? view.seats : undefined
        const changes = live && state.role === 'coach' && list ? seats(list) : undefined
        const resend = greeting && lock && view.phase === 'drawing' && !view.mine && view.round.id === lock.roundId
        set({ ...changes, view, advancedFrom, waiting: !!(reading || state.pendingCode || until || reveal || resend), fault,
          ...(greeting && { at: 'open' }), held: !!pending, ...(!pending && { editWords: undefined, editLock: undefined }) })
        if (words && !greeting && view.phase === 'writing' && view.before) {
          send({ ...words, roundId: view.roundId })
        }
        if (!greeting) return
        // Only the greeting tells us whether the last send reached the room. Retry once.
        if (resend && wire.send(lock) === false) retry = lock
        if (pending) {
          const late = pending
          pending = null
          send(late)
        }
      }
    },
    lost(why, clear, matchEnded) {
      stopReveal()
      welcomed = false
      rewrite = until = null
      if (matchEnded) {
        pending = null
        retry = reading = null
        basis = ''
        return set({ ...JOINING, at: 'no-room', matchEnded: true })
      }
      set({ at: why, pendingCode: undefined, view: clear ? null : state.view, waiting: !!(reading || retry) && why === 'left', fault: playerNotice(state.fault) })
    },
  })

  /** Only one form can wait for the line. A second press must not replace its answer. */
  function send(msg: ClientMsg) {
    if (state.matchEnded || state.pendingCode || reading || rewrite || pending) return
    // Never replay a seat change after a drop. Someone else may have joined.
    if (msg.type === 'new-code') {
      if (!live || state.role !== 'coach' || state.waiting || state.at !== 'open') return
      if (wire.send(msg) === false) return set({ at: 'left' })
      return set({ ...seats(msg), pendingCode: msg.seat, waiting: true, fault: null })
    }
    if (state.role === 'coach') basis = decisionFor(state.view)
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
      if (!msg.goals.length) return set({ fault: 'Pick at least one answer below the sentence.' })
    }
    if (msg.type === 'lock' && lockSlot) {
      retry = null
      keep(lockSlot, { roundId: msg.roundId, arrow: arrowOf(msg.draft) })
    }
    // Keep the reveal until submission. Only the room can name the next round.
    const change = msg.type === 'seal' && state.view?.phase === 'revealed' && state.view.now.id === msg.roundId ? msg : null
    if (state.at !== 'open' || wire.send(change ? { type: 'next', roundId: change.roundId } : msg) === false) {
      pending = msg
      const edit = () => {
        if (pending !== msg) return
        if (msg.type === 'lock' && lockSlot) keep(lockSlot, null)
        pending = null
        set({ held: false, editWords: undefined, editLock: undefined })
      }
      return set({ held: true, fault: null, editWords: msg.type === 'seal' ? edit : undefined, editLock: msg.type === 'lock' ? edit : undefined })
    }
    rewrite = change
    if (live && state.role === 'coach' && msg.type === 'reveal') {
      if (!reveal) retryUntil = pageTime() + REVEAL_AFTER
      reveal = msg
    }
    until = msg.type === 'pick' ? v => 'habit' in v && v.habit.id === msg.habitId
      : msg.type === 'seal' ? v => v.phase !== (change ? 'revealed' : 'writing')
      : msg.type === 'finish' ? v => v.phase !== 'revealed' || v.now.id !== msg.roundId
      : null
    if (msg.type === 'lock' && lockSlot) retry = msg
    set({ waiting: true, held: false, editLock: undefined, editWords: undefined, fault: null, ...(change && { advancedFrom: change.roundId }) })
  }
  return {
    get: () => state, send,
    subscribe(tell) { listeners.add(tell); return () => { listeners.delete(tell) } },
    close() { stopReveal(); listeners.clear(); state = JOINING; wire.close() },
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
