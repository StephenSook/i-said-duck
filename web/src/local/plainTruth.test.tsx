import { afterEach, expect, it, vi } from 'vitest'
import type { ClientMsg } from '@duck/contracts'
import { inRouter } from './recorded.testing.ts'
import { sample } from '../content.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { PlayScreen } from '../routes/Play.tsx'
import { Results, RoundResult } from '../routes/Saved.tsx'
import { Round } from '../routes/Solo.tsx'
import { Steps } from '../routes/Steps.tsx'
import { RoundsSoFar } from '../reveal/Compare.tsx'
import { lineWords } from '../ui/Join.tsx'
import { GOALS } from '../ui/words.ts'
import { InLiveRoom } from './inLiveRoom.ts'
import { opensAt, pageTime } from './clock.ts'
import { connect, type Heard } from './link.ts'
import { seatKey, setVisit } from './liveTicket.ts'
import { apply, newRoom, recordOf, viewFor, type Room } from './room.ts'
import { saveStep, type Side } from './useSteps.ts'

const roomId = 'r'.repeat(22)
const invite = 'i'.repeat(22)
const token = 't'.repeat(22)
const start = newRoom(sample, { id: roomId })
const seal = (room: Room, wording: string): Extract<ClientMsg, { type: 'seal' }> => ({
  type: 'seal', roundId: room.now.id, wording, goals: [GOALS[0]!.goal],
})
function send(room: Room, msg: ClientMsg) {
  const result = apply(room, 'coach', msg, { now: room.now.revealFrom })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}
const play = (room: Room, words: string) => send(send(room, seal(room, words)), { type: 'reveal', roundId: room.now.id })
const again = (room: Room) => send(room, { type: 'next', roundId: room.now.id })
const first = play(start, 'Wait here.')
const rewrite = again(first)
const second = play(rewrite, 'Wait at the gate.')
const third = play(again(second), 'Wait at the corner.')
const done = send(second, { type: 'finish', roundId: second.now.id, leftOpen: true, who: '', withWhat: '', when: '', skipIf: '' })

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, text: string) => { data.set(key, text) },
    removeItem: (key: string) => data.delete(key),
  }
}
function full() { throw new DOMException('Full', 'QuotaExceededError') }
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

function join(role: 1 | 'coach') {
  let events!: Heard
  const send = vi.fn()
  const link = connect({ roomId, ...(role === 1 ? { seatCode: invite } : { token, remember: false }),
    dial: (_, heard) => { events = heard; return { send, close: vi.fn() } } })
  events.open()
  events.message({ type: 'welcome', role, token })
  const show = (room: Room) => events.message({ type: 'view', view: viewFor(role, room) })
  return { link, show, events, send }
}

it('warns when only the original invite can reopen the seat', () => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', { ...storage(), setItem: full })
  setVisit({ address: null })
  const { link, show } = join(1)
  show(start)
  expect(seatKey(roomId, invite)).toBe(token)
  expect(seatKey(roomId)).toBeNull()
  expect(lineWords(link.get(), true)).toMatch(/keep this page open.*keep the link/i)
})

it('shows the same warning on return to an unsaved opening', () => {
  const step = { room: start, side: '' as const, saved: false }
  const html = inRouter(<Round step={step} link={null} go={vi.fn()} start={() => start} />)
  expect(html.includes('Not saved. Keep this page open.')).toBe(true)
})

it('shows one warning before the content of each unsaved solo step', () => {
  const tab = storage()
  vi.stubGlobal('sessionStorage', tab)
  expect(saveStep('first', { room: first, side: '' })).toBe(true)
  tab.setItem = full
  function check(room: Room, side: Side = '') {
    const saved = saveStep('later', { room, side }, 'first')
    expect(saved).toBe(false)
    const render = (saved: boolean) => inRouter(<Steps room={room} coach={viewFor('coach', room)} side={side}
      seat={null} saved={saved} fault={null} tell={vi.fn()} show={vi.fn()} restart={vi.fn()} onRead={vi.fn()} chooseRecording={vi.fn()} />)
    const words = 'Not saved. Keep this page open.'
    const html = render(saved)
    expect.soft(html.split(words).length, side || room.phase).toBe(2)
    expect.soft(html.startsWith('<p') && html.split('</p>')[0]!.includes(words), side || room.phase).toBe(true)
    expect(render(true).includes(words)).toBe(false)
  }
  check(rewrite)
  check(second)
  check(second, 'compare')
  check(second, 'last')
  check(done)
})

it('keeps the room numbers when a fresh coach only sees rounds 2 and 3', () => {
  const view = viewFor('coach', third)
  if (view.phase !== 'revealed' || !view.before) throw Error('Missing comparison')
  const rounds = [view.before, view.now]
  expect(rounds.map(s => s.id)).toEqual(['round-2', 'round-3'])
  const list = inRouter(<RoundsSoFar rounds={rounds} />)
  expect(list).toContain('Round 3.')
  expect(list).toContain('Round 2.')
  expect(list).not.toContain('Round 1.')
  expect(list).toContain('Round 1 is missing.')
  expect(inRouter(<RoundsSoFar rounds={third.shown} />)).not.toContain('missing')
})

it('uses the saved round id for a single shared result', () => {
  const page = inRouter(<RoundResult room={{ ...done, shown: done.shown.slice(1) }} />)
  expect(page.match(/<h2[^>]*>Round [^<]*/)?.[0]).toContain('Round 2')
})

it('names the earlier saved round by id', () => {
  const rounds = third.shown.slice(1)
  const player = rounds[1]!.scene.players.find(p => p.seat === 1)!
  const mine = { path: [{ x: player.x, y: player.y }], endLevel: player.level, hold: true as const, leaveAt: 0, stamp: null }
  const session = { id: roomId, rounds, line: 'Leave it open.', card: done.card!, savedAt: rounds[1]!.sealedAt }
  const html = inRouter(<Results reply={{ session, mine, visitorToken: token }} fault={null} />)
  expect(html.match(/<h3[^>]*>Round [^<]*/)?.[0]).toContain('Round 2')
})

it.each(['wait', 'leave', 'move'])('retries an early reveal only in the same open round (%s)', action => {
  vi.useFakeTimers()
  const { link, show, events, send: sent } = join('coach')
  const room = send(start, seal(start, 'Watch the corner.'))
  show(room)
  const reveal = { type: 'reveal', roundId: room.now.id } as const
  link.send(reveal)
  const early = apply(room, 'coach', reveal, { now: room.now.sealedAt })
  if (!('refused' in early)) throw Error('Expected the room to wait')
  events.message({ type: 'refused', ...early.refused })
  show(room)
  expect(link.get().fault).toMatch(/try again/i)
  expect(link.get().waiting).toBe(true)
  if (action === 'leave') events.lost('left')
  if (action === 'move') show(first)
  vi.advanceTimersByTime(2500)
  expect(sent.mock.calls.filter(([msg]) => msg.type === 'reveal')).toHaveLength(action === 'wait' ? 2 : 1)
  link.close()
})

it('waits a full drawing period on a coach clock one minute ahead', () => {
  let elapsed = 0
  vi.stubGlobal('performance', { timeOrigin: Date.now(), now: () => elapsed })
  vi.stubGlobal('sessionStorage', storage())
  const { link, show } = join('coach')
  show(start)
  const msg = seal(start, 'Watch the corner.')
  link.send(msg)
  const result = apply(start, 'coach', msg, { now: Date.now() - 60_000 })
  if ('refused' in result) throw Error(result.refused.why)
  show(result.room)
  const screen = () => inRouter(<InLiveRoom value><CoachScreen {...link.get()} view={link.get().view!}
    slot={roomId} busy={false} ticket={null} send={link.send} onNew={vi.fn()} /></InLiveRoom>)
  expect(screen().includes('Nobody answered')).toBe(false)
  expect(screen().match(/<button[^>]*disabled[^>]*>Show it in 30 s/)).toBeTruthy()
  elapsed = 12_000
  show(result.room)
  expect(screen()).toContain('Show it in 18 s')
  link.close()
  const reload = join('coach')
  reload.show(result.room)
  const view = reload.link.get().view!
  if (view.phase !== 'coach-waiting') throw Error('Missing wait')
  const remaining = () => opensAt(view.revealFrom, pageTime(), roomId, view.round) - pageTime()
  expect(remaining()).toBe(18_000)
  elapsed = 29_999
  expect(remaining()).toBe(1)
  elapsed++
  expect(remaining()).toBe(0)
})

it('only the tab whose next succeeded can lock its rewrite', () => {
  vi.useFakeTimers()
  const a = join('coach'), b = join('coach')
  const words = seal(first, 'Wait here.')
  const next = { type: 'next', roundId: first.now.id } as const
  const outgoing = (tab: typeof a) => tab.send.mock.calls.slice(1).map(([msg]) => msg as ClientMsg)
  for (const tab of [a, b]) {
    tab.show(first)
    tab.link.send(tab === a ? words : seal(first, 'Go now.'))
    expect(outgoing(tab)[0]).toEqual(next)
  }
  // Room.act broadcasts A's success to both before it handles B's next.
  for (const tab of [a, b]) {
    tab.show(rewrite)
    expect.soft(outgoing(tab).some(m => m.type === 'seal')).toBe(false)
  }
  const refuse = (tab: typeof a, message: ClientMsg) => {
    const step = apply(rewrite, 'coach', message, { now: 0 })
    if (!('refused' in step)) throw Error('Expected a refusal')
    tab.events.message({ type: 'refused', ...step.refused })
    tab.show(rewrite)
  }
  refuse(b, next)
  for (const tab of [b, a]) {
    const check = outgoing(tab)[1]!
    expect(check).toEqual({ type: 'hello', token })
    refuse(tab, check)
  }
  expect(outgoing(b).map(m => m.type)).toEqual(['next', 'hello'])
  expect(b.link.get()).toMatchObject({ waiting: false, fault: expect.stringMatching(/another tab/i) })
  expect(outgoing(a).at(-1)).toEqual({ ...words, roundId: rewrite.now.id })
  expect(a.link.get().waiting).toBe(true)
  a.show(send(rewrite, seal(rewrite, words.wording)))
  expect(a.link.get().waiting).toBe(false)
})

it.each(['drop', 'silence'])('asks again instead of sending words after %s during the advance', how => {
  vi.useFakeTimers()
  const tab = join('coach')
  tab.show(first)
  tab.link.send(seal(first, 'Wait here.'))
  tab.show(rewrite)
  if (how === 'drop') {
    tab.events.lost('left')
    tab.events.open()
    tab.events.message({ type: 'welcome', role: 'coach', token })
    tab.show(rewrite)
  }
  vi.advanceTimersByTime(30_000)
  expect(tab.send.mock.calls.some(([m]) => m.type === 'seal')).toBe(false)
  expect(tab.link.get()).toMatchObject({ waiting: false, fault: expect.stringMatching(/words.*again/i) })
})

it('does not trust a line where the room warned that it can drop messages', () => {
  vi.useFakeTimers()
  const tab = join('coach')
  tab.show(first)
  tab.events.message({ type: 'refused', field: 'message', why: 'Too many messages at once.', fix: 'Wait a few seconds.' })
  tab.link.send(seal(first, 'Go now.'))
  tab.show(rewrite) // Another tab advanced while this next was dropped.
  if (tab.send.mock.calls.at(-1)![0].type === 'hello') {
    tab.events.message({ type: 'refused', field: 'type', why: 'You are already in this room.', fix: 'Carry on.' })
    tab.show(rewrite)
  }
  expect(tab.send.mock.calls.some(([m]) => m.type === 'seal')).toBe(false)
  expect(tab.link.get()).toMatchObject({ waiting: false, fault: expect.stringMatching(/words.*again/i) })
})

it('does not start another wait when the returning coach missed the whole countdown', () => {
  vi.stubGlobal('sessionStorage', storage())
  vi.stubGlobal('performance', { timeOrigin: Date.now(), now: () => 0 })
  const { link, show, events } = join('coach')
  show(start)
  events.lost('left')
  const locked = apply(start, 'coach', seal(start, 'Wait here.'), { now: pageTime() - 31_000 })
  if ('refused' in locked) throw Error(locked.refused.why)
  events.open()
  events.message({ type: 'welcome', role: 'coach', token })
  show(locked.room)
  const view = link.get().view!
  if (view.phase !== 'coach-waiting') throw Error('Missing wait')
  expect(opensAt(view.revealFrom, pageTime(), roomId, view.round)).toBeLessThanOrEqual(pageTime())
})

it.each([true, false])('asks for a new code on close without a shared key, tab saved = %s', tab => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', { ...storage(), setItem: full })
  vi.stubGlobal('sessionStorage', tab ? storage() : { ...storage(), setItem: full })
  setVisit({ address: null })
  const { link, show } = join(1)
  show(start)
  expect(link.get().saved).toBe(tab)
  expect(seatKey(roomId)).toBe(tab ? token : null)
  const warning = lineWords(link.get(), true)
  expect(warning).toMatch(/coach.*(new|another) code/i)
  expect(warning).not.toMatch(/keep the link/i)
})

const drawing = send(start, seal(start, 'Wait here.'))
const roundId = drawing.now.id
function hold(seat: 1 | 2, room = drawing) {
  const { x, y, level } = recordOf(room).scene.players.find(p => p.seat === seat)!
  return { path: [{ x, y }], endLevel: level, hold: true as const, leaveAt: 0, stamp: null }
}
const lock = { type: 'lock', roundId, draft: hold(1) } as const
const reason = { type: 'reason', roundId, reason: { word: 'wait', basis: 'chose-it' } } as const
const guess = { type: 'guess', roundId, aboutSeat: 2, draft: hold(2) } as const
function answer(room: Room, msg: ClientMsg) {
  const step = apply(room, 1, msg, { now: 0 })
  if ('refused' in step) throw Error(step.refused.why)
  return step.room
}
const locked = answer(drawing, lock)
const guessing = answer(locked, reason)
const reveal = (room: Room) => send(room, { type: 'reveal', roundId })
function player(room: Room) {
  vi.useFakeTimers()
  vi.stubGlobal('sessionStorage', storage())
  vi.stubGlobal('localStorage', storage())
  const tab = join(1)
  tab.show(room)
  const back = (view: Room) => {
    tab.events.open()
    tab.events.message({ type: 'welcome', role: 1, token })
    tab.show(view)
  }
  const sent = () => tab.send.mock.calls.map(([m]) => m as ClientMsg).filter(m => m.type !== 'hello')
  return { ...tab, back, sent }
}

it('the drawing view after a path refusal cannot release the replacement or spend its retry', () => {
  const { link, events, show, back, sent } = player(drawing)
  const far = { ...lock, draft: { ...lock.draft, hold: undefined, path: [...lock.draft.path, { x: 99, y: 99 }] } }
  const result = apply(drawing, 1, far, { now: 0 })
  if (!('refused' in result)) throw Error('Expected a refusal')
  expect(result.refused.fix).toContain('closer')
  link.send(far)
  events.message({ type: 'refused', ...result.refused })
  link.send(lock)
  show(drawing)
  expect.soft(link.get().waiting).toBe(true)
  events.lost('left')
  back(drawing)
  expect(sent()).toEqual([far, lock, lock])
  show(locked)
  expect(link.get().waiting).toBe(false)
})

const choices = [
  { msg: reason, room: locked, warning: /word/ },
  { msg: guess, room: guessing, warning: /guess/ },
]
it.each(choices)('warns when a sent $msg.type disappears before reveal', ({ msg, room, warning }) => {
  const { link, events, sent, back, show } = player(room)
  link.send(msg)
  events.lost('left')
  back(reveal(room))
  show(reveal(room))
  expect(sent()).toEqual([msg])
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: expect.stringMatching(warning) })
  const html = inRouter(<PlayScreen view={link.get().view!} seat={1} slot={roomId} busy={false} fault={link.get().fault} send={link.send} />)
  expect(html.split(link.get().fault!).length).toBe(2)
})

it('a second drop keeps the retry locked until the next greeting, with no third send', () => {
  const { link, events, back, sent } = player(drawing)
  link.send(lock)
  events.lost('left')
  back(drawing)
  events.lost('left')
  expect.soft(link.get().waiting).toBe(true)
  link.send({ ...lock, draft: { ...lock.draft, stamp: { ability: 'Drone', at: 0 } } })
  back(drawing)
  expect(sent()).toEqual([lock, lock])
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: expect.stringMatching(/arrow/i) })
})

it('drops an offline lock when the next drawing is the first news', () => {
  const { link, events, back, sent } = player(drawing)
  events.lost('left')
  link.send(lock)
  back(send(rewrite, seal(rewrite, 'Go now.')))
  expect.soft(sent()).toEqual([])
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: expect.stringMatching(/round/i) })
  const next = { ...lock, roundId: rewrite.now.id, draft: hold(1, rewrite) }
  link.send(next)
  expect(sent()).toEqual([next])
})

function orders(steps: string[]): string[][] {
  return steps.length ? steps.flatMap(s => orders(steps.filter(t => t !== s)).map(rest => [s, ...rest])) : [[]]
}
const cases = [{ msg: lock, room: drawing, warning: /answer|arrow/ }, ...choices]
function otherChoice(msg: typeof cases[number]['msg']) {
  return msg.type === 'reason' ? { ...msg, reason: { ...msg.reason, word: 'here' } }
    : { ...msg, draft: { ...msg.draft, stamp: { ability: 'Drone', at: 0 } } }
}
const sequences = orders(['drop', 'view', 'refuse', 'reveal'])
const walks = cases.flatMap(c => sequences.flatMap(steps => [false, true].map(other => ({ ...c, steps, other }))))
it.each(walks)('$msg.type through $steps, other tab answers = $other', ({ msg, room, steps, warning, other }) => {
  const { link, events, show, back, sent } = player(room)
  link.send(msg)
  let current = room
  let waiting = true, sends = 1
  for (const step of steps) {
    const outstanding = waiting
    if (step === 'drop') {
      events.lost('left')
      expect(link.get().waiting).toBe(waiting)
      back(current)
      if (waiting && msg.type === 'lock') sends++
      else waiting = false
    } else {
      if (step === 'refuse') {
        const field = current.phase === 'revealed' ? 'phase' : msg.type === 'reason' ? 'word' : 'path'
        events.message({ type: 'refused', field, why: 'Try again.', fix: 'Check it.' })
        waiting = false
      }
      if (step === 'view' && other && current.phase !== 'revealed') {
        current = answer(room, otherChoice(msg))
        waiting = false
      }
      if (step === 'reveal') {
        current = reveal(current)
        waiting = false
      }
      show(current) // A refusal comes with the current view, even after reveal.
    }
    if (waiting || current !== room) link.send(msg)
    expect(sent()).toEqual(Array(sends).fill(msg))
    expect(link.get()).toMatchObject({ waiting, held: false, view: viewFor(1, current) })
    if (outstanding && !waiting && (step === 'drop' || step === 'reveal')) expect(link.get().fault).toMatch(warning)
    if (waiting) expect(link.get().fault).toBeNull()
    expect(link.get().fault ?? '').not.toMatch(/locked in|counts for|was counted|kept your/i)
  }
  events.lost('left')
  back(send(rewrite, seal(rewrite, 'Go now.')))
  link.send(msg)
  expect(sent()).toHaveLength(sends)
  expect(link.get()).toMatchObject({ waiting: false, held: false })
})

it.each(cases)('accepts a confirmed $msg.type without a warning after a drop', ({ msg, room }) => {
  const { link, events, back, sent, show } = player(room)
  link.send(msg)
  events.lost('left')
  const counted = answer(room, msg)
  back(counted)
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: null })
  link.send(msg)
  show(reveal(counted))
  expect(link.get().fault).toBeNull()
  expect(sent()).toEqual([msg])
})

it('asks for a fresh view if only old drawing news arrives after a lock', () => {
  const { link, show, back, sent } = player(drawing)
  link.send(lock)
  for (let i = 0; i < 2; i++) {
    show(drawing)
    vi.advanceTimersByTime(30_000)
    expect(link.get()).toMatchObject({ at: 'left', waiting: true })
    back(drawing)
  }
  expect(sent()).toEqual([lock, lock])
  expect(link.get()).toMatchObject({ waiting: false, held: false, fault: expect.stringMatching(/arrow/) })
})

it.each(cases)('does not resend a $msg.type that another tab supplied', ({ msg, room }) => {
  const { events, link, back, sent } = player(room)
  link.send(msg)
  events.lost('left')
  const counted = answer(room, otherChoice(msg))
  back(counted)
  expect(sent()).toEqual([msg])
  expect(link.get().waiting).toBe(false)
  if (msg.type !== 'reason') expect(link.get().fault).toMatch(/different/)
  else {
    events.lost('left')
    back(reveal(counted))
    expect(link.get().fault).toMatch(/word/)
  }
})

it.each(['sent', 'offline'])('does not label a different guess as yours after a drop (%s)', how => {
  const { link, events, back, sent } = player(guessing)
  if (how === 'sent') link.send(guess)
  events.lost('left')
  if (how === 'offline') link.send(guess)
  back(answer(guessing, otherChoice(guess)))
  expect(sent()).toEqual(how === 'sent' ? [guess] : [])
  const { view, fault } = link.get()
  const html = inRouter(<PlayScreen view={view!} seat={1} slot={roomId} busy={false} fault={fault} send={link.send} />)
  expect(html).toContain(fault!)
  expect(html.includes('Your guess is kept')).toBe(false)
})
