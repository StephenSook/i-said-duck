import { afterEach, expect, it, vi } from 'vitest'
import type { ClientMsg } from '@duck/contracts'
import { inRouter } from './recorded.testing.ts'
import { sample } from '../content.ts'
import { CoachScreen } from '../routes/Coach.tsx'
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
import { apply, newRoom, viewFor, type Room } from './room.ts'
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
