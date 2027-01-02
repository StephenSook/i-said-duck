import { roomKind, roomSeason } from './roomKind.ts'
import { seatKey, saveSeat, updateTicket, type CoachTicket } from './liveTicket.ts'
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
export const OTHER_GUESS = 'The room kept a different guess for this seat.'
const UNSURE_GUESS = 'We could not confirm your guess.'
const UNSURE_REASON = 'We could not confirm your word.'
const MISSED_ROUND = 'Your arrow missed the last round. Draw again for this one.'
const CHECK_WORDS = 'Your words were not sent. Check them and try again.'
export const UNSURE_LOCK = 'We could not confirm your arrow. Ask the coach if it counted.'
const CHANGED = 'The reading changed. Check it again.'
const notices = [ELSEWHERE, LATE_LOCK, OTHER_LOCK, UNSURE_LOCK, MISSED_ROUND, LATE_REASON, OTHER_REASON, UNSURE_REASON, MISSED_GUESS, OTHER_GUESS, UNSURE_GUESS]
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
  shared?: boolean       // the original invite can find a copy outside this tab
}
export type Send = (msg: ClientMsg) => void
export type RoomLink = { get: () => LinkState; subscribe: (tell: () => void) => () => void; send: Send; close: () => void }

const JOINING: LinkState = { mismatch: null, at: 'joining', role: null, view: null, fault: null, waiting: false, held: false, saved: true }
const pageOf = (v: View | null) => (v ? `${v.phase}-${'round' in v ? v.round.id : 'now' in v ? v.now.id : ''}` : '')
type Arrow = Extract<ClientMsg, { type: 'lock' }>['draft']
type Choice = Extract<ClientMsg, { type: 'lock' | 'reason' | 'guess' | 'skip-guess' }>
function playerChoice(msg: ClientMsg): msg is Choice {
  return msg.type === 'lock' || msg.type === 'reason' || msg.type === 'guess' || msg.type === 'skip-guess'
}

function stillOpen(msg: Choice, view: View) {
  if (view.phase === 'guessing') return view.round.id === msg.roundId && !view.myGuess &&
    (msg.type === 'skip-guess' || msg.type === 'guess' && view.aboutSeat === msg.aboutSeat)
  if (view.phase !== 'drawing' || view.round.id !== msg.roundId) return false
  return msg.type === 'lock' ? !view.mine : msg.type === 'reason' && !!view.mine && !view.myReason
}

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
  let rewrite: { words: Extract<ClientMsg, { type: 'seal' }>; step: 'next' | 'hello' | 'view' } | null = null
  let lockSlot = ''
  let sent: { msg: Choice; retried: boolean } | null = null
  // Guessing confirms that this seat gave a reason, but hides which word until reveal.
  let hidden: Extract<Choice, { type: 'reason' }> | null = null
  let basis = ''
  let reading: Extract<ClientMsg, { type: 'coach-reading' }> | null = null
  let welcomed = false      // the next view is the greeting, not an answer
  let throttled = false     // after one warning the room can discard messages without answering
  // Another person's news may come first. The coach waits for the view that answers her own message.
  let until: ((view: View) => boolean) | null = null
  let justRefused = false   // the view after a refusal must not wipe the reason
  let reveal: Extract<ClientMsg, { type: 'reveal' }> | null = null
  let retryUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function after(ms: number, action: () => void) {
    clearTimeout(timer)
    timer = setTimeout(action, ms)
  }
  function stopReveal() {
    clearTimeout(timer)
    reveal = null
    retryUntil = 0
  }
  const set = (change: Partial<LinkState>) => { state = { ...state, ...change }; for (const tell of listeners) tell() }

  const seats = (event: Parameters<typeof updateTicket>[1]) => updateTicket(roomId, event, state.ticket ?? ticket, !!state.ticket && !state.saved)

  function playerView(view: View, greeting: boolean, fault: string | null) {
    // A text is a round this arrow surely missed. Anything else waits until the room shows what became of it.
    const saved = kept<string | { roundId: string; arrow?: string; other?: true }>(lockSlot)
    const roundId = typeof saved === 'string' ? saved : saved?.roundId
    const current = 'round' in view ? view.round.id : view.phase === 'revealed' ? view.now.id : null
    const same = roundId === current
    const mine = view.phase === 'drawing' ? view.mine : view.phase === 'revealed' ? view.now.answers.find(a => a.seat === state.role) : null
    if (mine && !same && view.phase === 'drawing' && !(state.view?.phase === 'drawing' && state.view.mine)) {
      const pad = kept<{ hold: boolean; path: unknown[] }>(`duck-draft-${roomId}-${view.round.id}-${state.role}-${seasonId}`)
      if (pad?.hold || pad?.path?.length) fault = ELSEWHERE
    }
    // Guessing hides the arrow. Only an unsent lock tells us another tab sent it.
    if (pending?.type === 'lock' && (live ? !stillOpen(pending, view) : mine || ['guessing', 'revealed', 'finished'].includes(view.phase))) {
      if (live && pending.roundId !== current) fault = MISSED_ROUND
      if (view.phase === 'guessing' && same) fault = ELSEWHERE
      pending = null
    }
    if (live && sent?.msg.type === 'lock' && sent.msg.roundId !== current) fault = UNSURE_LOCK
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

    const reason = view.phase === 'revealed' ? view.now.reasons.find(r => r.seat === state.role)?.reason
      : view.phase === 'drawing' ? view.myReason : null
    if (pending && playerChoice(pending) && pending.type !== 'lock' && !stillOpen(pending, view)) {
      if (pending.type === 'reason') fault = current === pending.roundId && (view.phase === 'guessing' || reason) ? OTHER_REASON : LATE_REASON
      if (pending.type === 'guess') fault = view.phase === 'guessing' && current === pending.roundId && view.myGuess
        && arrowOf(pending.draft) !== arrowOf(view.myGuess) ? OTHER_GUESS : MISSED_GUESS
      pending = null
    }

    if (sent) {
      const { msg, retried } = sent
      const open = stillOpen(msg, view)
      if (greeting && open && msg.type === 'lock' && !retried) {
        // Only a greeting sees what survived the drop. A regular view may predate this send.
        if (wire.send(msg) !== false) {
          sent.retried = true
          if (live) watchAnswer()
        }
      } else if (!live || greeting || !open) {
        sent = null
        if (live && open && msg.type === 'lock' && retried) fault = UNSURE_LOCK
        if (msg.type === 'reason') hidden = msg
        if (msg.type === 'guess') {
          if (view.phase !== 'guessing' || view.round.id !== msg.roundId || !view.myGuess) fault = UNSURE_GUESS
          else if (arrowOf(msg.draft) !== arrowOf(view.myGuess)) fault = OTHER_GUESS
        }
      }
    }
    if (hidden && !(view.phase === 'guessing' && current === hidden.roundId)) {
      if (current !== hidden.roundId || !reason) fault = UNSURE_REASON
      else if (reason.word !== hidden.reason.word || reason.basis !== hidden.reason.basis) fault = OTHER_REASON
      hidden = null
    }
    return fault
  }

  const events: Heard = {
    // The seat stays. A map that failed once may come with the next view.
    mismatch(season) { set({ ...JOINING, role: state.role, at: 'refused', mismatch: season }) },
    open() {
      throttled = false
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
          sent = hidden = null
          reading = null
          pending = null
        }
        lockSlot = typeof msg.role === 'number' ? `duck-late-${roomId}-${seasonId}-${msg.role}` : ''
        key = msg.token
        welcomed = true
        if (remember && !live && seatCode) keep(codeSlot, seatCode)
        const saved = !remember ? { saved: true } : !live ? { saved: keep(slot, msg.token) }
          : state.role === null && seatCode && msg.role !== 'coach' ? saveSeat(roomId, seatCode, msg.token) : {}
        set({ role: msg.role, pendingCode: undefined, fault: state.role === msg.role ? state.fault : null, ...saved })
      } else if (msg.type === 'refused') {
        if (msg.field === 'message') throttled = true
        // A second coach hello gets a private type refusal and a view.
        // On this same line any refusal of next must have come first.
        if (live && state.at === 'open' && state.role === 'coach' && msg.field === 'type') {
          if (rewrite?.step === 'hello') rewrite.step = 'view'
          return
        }
        if (live && lockSlot && state.at === 'open' && !sent) return
        if (live && msg.field === 'time' && reveal && state.at === 'open' && state.view?.phase === 'coach-waiting'
          && state.view.round.id === reveal.roundId && pageTime() < retryUntil) {
          after(2000, () => {
            if (reveal && state.at === 'open') send(reveal)
          })
          return set({ waiting: true, fault: "Players still have time. We'll try again in 2 seconds." })
        }
        stopReveal()
        if (lockSlot && sent?.msg.type === 'lock') keep(lockSlot, null)
        sent = null
        reading = null
        const fault = live && rewrite && msg.field === 'roundId' && state.view?.phase === 'writing'
          ? 'Another tab started this round. Check your words and try again.' : `${msg.why} ${msg.fix}`
        rewrite = until = null
        justRefused = true
        set({ at: state.at === 'open' ? 'open' : 'refused', fault, waiting: false, pendingCode: undefined, advancedFrom: undefined })
      } else if (msg.type === 'view') { // anything else is news this page does not know yet
        const page = msg.view
        if (reveal && (page.phase !== 'coach-waiting' || page.round.id !== reveal.roundId)) stopReveal()
        if (live && !welcomed && page.phase === 'coach-waiting' && state.view && pageOf(state.view) !== pageOf(page))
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
        let fault = moved ? null : greeting ? playerNotice(state.fault) : state.fault
        if (greeting && state.fault === CHECK_WORDS && (view.phase === 'writing' || view.phase === 'revealed')) fault = CHECK_WORDS
        if (lockSlot) fault = playerView(view, greeting, fault)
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
        let words = null
        if (rewrite && !until) {
          if (greeting || view.phase !== 'writing' || !view.before) rewrite = null
          else if (!live || rewrite.step === 'view') {
            words = { ...rewrite.words, roundId: view.roundId }
            rewrite = null
          } else if (rewrite.step === 'next') {
            if (!throttled && key && wire.send({ type: 'hello', token: key }) !== false) rewrite.step = 'hello'
            else { rewrite = null; fault = CHECK_WORDS }
          }
        }
        const advancedFrom = until || view.phase === 'writing' && view.before ? state.advancedFrom : undefined
        const list = view.phase === 'lobby' ? view : view.phase === 'writing' ? view.seats : undefined
        const changes = live && state.role === 'coach' && list ? seats(list) : undefined
        const waiting = !!(reading || state.pendingCode || until || reveal || rewrite || sent)
        if (!waiting) clearTimeout(timer)
        set({ ...changes, view, advancedFrom, waiting, fault,
          ...((greeting || state.mismatch) && { at: 'open', mismatch: null }), held: !!pending, ...(!pending && { editWords: undefined, editLock: undefined }) })
        if (words) send(words)
        if (greeting && pending) {
          const late = pending
          pending = null
          send(late)
        }
      }
    },
    lost(why, clear, matchEnded) {
      stopReveal()
      welcomed = false
      if (!live && sent?.retried) sent = null
      const fault = live && (rewrite || state.fault === CHECK_WORDS) ? CHECK_WORDS : playerNotice(state.fault)
      rewrite = until = null
      if (matchEnded) {
        pending = null
        sent = hidden = reading = null
        basis = ''
        return set({ ...JOINING, at: 'no-room', matchEnded: true })
      }
      set({ at: why, pendingCode: undefined, view: clear ? null : state.view, waiting: !!(reading || sent) && why === 'left', fault })
    },
  }
  let wire = dial(roomId, events)

  // Other news can stop the socket's silence timer. Ask for a fresh view on a new line.
  function watchAnswer() {
    after(10_000, () => {
      wire.close()
      wire = dial(roomId, events)
      events.lost('left')
    })
  }

  /** Only one form can wait for the line. A second press must not replace its answer. */
  function send(msg: ClientMsg) {
    if (state.matchEnded || state.pendingCode || reading || rewrite || pending || live && sent) return
    if (live && playerChoice(msg) && (!state.view || !stillOpen(msg, state.view))) return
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
      if (live && until) return
      const fault = checkWording(msg.wording.trim())?.refused
      if (fault) return set({ fault: `${fault.why} ${fault.fix}` })
      if (!msg.goals.length) return set({ fault: 'Pick at least one answer below the sentence.' })
    }
    if (msg.type === 'lock' && lockSlot) {
      sent = null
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
    rewrite = change && { words: change, step: 'next' }
    if (live && state.role === 'coach' && msg.type === 'reveal') {
      if (!reveal) retryUntil = pageTime() + REVEAL_AFTER
      reveal = msg
    }
    until = msg.type === 'pick' ? v => 'habit' in v && v.habit.id === msg.habitId
      : msg.type === 'seal' ? v => v.phase !== (change ? 'revealed' : 'writing')
      : msg.type === 'finish' ? v => v.phase !== 'revealed' || v.now.id !== msg.roundId
      : null
    if (lockSlot && playerChoice(msg) && (live || msg.type === 'lock')) sent = { msg, retried: false }
    if (live && (sent || msg.type === 'seal')) watchAnswer()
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
