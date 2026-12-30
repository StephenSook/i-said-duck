import type { ClientMsg, ServerMsg } from '@duck/contracts'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React renders the handoff for this test
import { MemoryRouter, NavigationType, Router } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { Together } from '../routes/Together.tsx'
import { Broken } from '../ui/Broken.tsx'
import { apply, newRoom, recordOf, viewFor, type Room } from './room.ts'
import { openRoom } from './tabs.ts'
import { openTicket } from './ticket.ts'
import { roundQuestion } from './useSteps.ts'
import { endVisit, keep, kept, unfinishedTable } from './keep.ts'
import { demoReveal, readTogether, saveTogether, prepareTogether } from './together.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: ReactNode }) => children }))
afterEach(() => vi.unstubAllGlobals())

const wording = 'Stay here.'
const seal = { type: 'seal', wording, roundId: 'round-1', goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] } satisfies ClientMsg

it('the shared host saves before the coach sees a change and reopens a locked seat with fresh codes', async () => {
  let room = newRoom(madeUp, { revealAfter: 0 })
  const phases: string[] = []
  async function open() {
    const ticket = { ...openTicket(), roomId: room.id }
    const table = await openRoom({ ticket, content: madeUp, tabs: false, local: {
      room, save: (next: Room) => { room = next; phases.push('saved ' + room.phase) },
    } })
    const join = async (hello: ClientMsg) => {
      const messages: ServerMsg[] = []
      const wire = table!.dial(room.id, {
        open() {}, lost() {}, mismatch() {},
        message(msg) { messages.push(msg); if (msg.type === 'view') phases.push(msg.view.phase) },
      })
      const send = async (msg: ClientMsg) => {
        messages.length = 0
        wire.send(msg)
        await expect.poll(() => messages.at(-1)?.type, { interval: 1 }).toBe('view')
        return messages.splice(0).at(-1)
      }
      return { send, messages, first: await send(hello) }
    }
    const coach = await join({ type: 'hello', token: ticket.coachToken })
    const seat = await join({ type: 'hello', seatCode: ticket.seatCodes[0]! })
    return { coach, seat, read: table!.read, close: table!.close }
  }

  const first = await open()
  phases.length = 0
  await first.coach.send(seal)
  expect(phases.slice(0, 2)).toEqual(['saved drawing', 'coach-waiting'])
  const me = recordOf(room).scene.players.find(p => p.seat === 1)!
  const draft = { path: [{ x: me.x, y: me.y }], hold: true as const, endLevel: me.level, stamp: null, leaveAt: 0 }
  await first.seat.send({ type: 'lock', roundId: 'round-1', draft })
  first.close()
  const second = await open()
  expect(second.coach.first).toMatchObject({ view: { phase: 'coach-waiting', lockedCount: 1 } })
  expect(second.seat.first).toMatchObject({ view: { phase: 'drawing', round: { wording }, mine: draft } })
  await second.coach.send({ type: 'reveal', roundId: seal.roundId })
  phases.length = 0
  second.read(seal.roundId, [1])
  await expect.poll(() => phases).toEqual(['saved revealed', 'revealed', 'revealed'])
  for (const link of [second.coach, second.seat]) {
    expect(link.messages.at(-1)).toMatchObject({ view: { now: { coachReading: [1] } } })
  }
  second.close()
  const third = await open()
  expect(third.coach.first).toMatchObject({ view: { now: { coachReading: [1] } } })
  third.read(seal.roundId, null)
  await expect.poll(() => third.seat.messages.at(-1)).toMatchObject({ view: { phase: 'revealed' } })
  expect(third.seat.messages.at(-1)).not.toHaveProperty('view.now.coachReading')
  third.close()
})

function storage() {
  const data: Record<string, string> = {}
  vi.stubGlobal('sessionStorage', Object.defineProperties(data, {
    setItem: { value: (key: string, text: string) => { data[key] = text } },
    getItem: { value: (key: string) => data[key] ?? null },
    removeItem: { value: (key: string) => { delete data[key] } },
  }))
  return data
}

function locked() {
  let { room } = readTogether(false)
  const step = (role: 1 | 'coach', msg: ClientMsg) => {
    const next = apply(room, role, msg, { now: 1000, hash: 'hash', salt: 'salt' })
    if ('refused' in next) throw Error(next.refused.why)
    room = next.room
  }
  step('coach', seal)
  const me = recordOf(room).scene.players.find(p => p.seat === 1)!
  step(1, { type: 'lock', roundId: seal.roundId, draft: { path: [{ x: me.x, y: me.y }], hold: true, endLevel: me.level, stamp: null, leaveAt: 0 } })
  step(1, { type: 'reason', roundId: seal.roundId, reason: { word: 'stay', basis: 'chose-it', feel: 'guessing' } })
  step(1, { type: 'skip-guess', roundId: seal.roundId })
  return room
}

it('asks before leaving a shared sentence or answer', () => {
  storage()
  const { room, turn } = readTogether(false)
  saveTogether(room, turn)
  expect(unfinishedTable()).toBe(false)
  const slot = 'duck-words-' + room.id + '-' + room.now.id
  keep(slot, { picked: [1] })
  expect(unfinishedTable()).toBe(false)
  keep(slot, { text: wording })
  expect(unfinishedTable()).toBe(true)
  const answered = locked()
  saveTogether(answered, turn)
  expect(unfinishedTable()).toBe(true)
  saveTogether(answered, { ...turn, demo: true })
  expect(unfinishedTable()).toBe(false)
})

it('a player can pass before giving a reason without losing the locked arrow on reload', () => {
  storage()
  const room = locked()
  room.now.reasons = []
  room.now.guesses = []
  saveTogether(room, { ...readTogether(false).turn, seat: 2 })
  const back = readTogether(true)
  expect(back.turn.seat).toBe(2)
  expect(back.room.now.answers).toEqual(room.now.answers)
  expect(back.room.now.reasons).toEqual([])
})

it('the logo ends the shared turn and clears practice drafts and rooms', () => {
  storage()
  const room = locked()
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: room.now.sealedAt })
  if ('refused' in result) throw Error(result.refused.why)
  saveTogether(result.room, readTogether(false).turn)
  expect(readTogether(true).room.now.answers).toHaveLength(1)
  const visit = 'duck-visit-' + 'v'.repeat(22)
  const drafts = ['duck-words-' + room.id, 'duck-line-' + room.id, 'duck-draft-alone-test', 'duck-seen-' + room.id,
    'duck-room-abcde-test', 'duck-coach-abcde', 'duck-table-test', 'duck-step-made-up', visit + '-draft-1']
  for (const key of drafts) keep(key, wording)
  keep(visit, 'pending')
  endVisit()
  expect(readTogether(true).resumed).toBe(false)
  expect(drafts.map(key => kept(key))).toEqual(drafts.map(() => null))
  expect(kept(visit)).toBe('pending')
})

it('the demo waits for all five unless the coach asks to see a partial round', () => {
  const room = locked()
  room.now.reasons = []
  room.now.guesses = []
  const coach = viewFor('coach', room)
  expect(demoReveal(false, coach)).toBeNull()
  expect(demoReveal(true, viewFor(1, room))).toBeNull()
  expect(demoReveal(true, viewFor('coach', { ...room, now: { ...room.now, answers: [] } }))).toBeNull()
  expect(demoReveal(true, coach)).toBeNull()
  if (coach.phase !== 'coach-waiting') throw Error(coach.phase)
  const roundId = room.now.id
  expect(demoReveal(true, { ...coach, lockedCount: 5 })).toBe(roundId)
  const result = apply(room, 'coach', { type: 'reveal', roundId: roundId! }, { now: room.now.sealedAt })
  if ('refused' in result) throw Error(result.refused.why)
  expect(demoReveal(true, viewFor('coach', result.room))).toBeNull()
  for (const role of ['coach', 1, 'screen'] as const) {
    const view = viewFor(role, result.room)
    if (view.phase !== 'revealed') throw Error(view.phase)
    expect(view.now.answers).toEqual(room.now.answers)
    expect(view.now.seats.filter(s => s.state === 'no-answer').map(s => s.seat)).toEqual([2, 3, 4, 5])
  }
})

it('a retry on a link keeps the handoff, while a new link starts fresh', () => {
  storage()
  saveTogether(locked(), readTogether(false).turn)
  const navigator = { createHref: vi.fn(), go: vi.fn(), push: vi.fn(), replace: vi.fn() }
  const page = new Broken({ children: createElement(Together) })
  const html = (resume = false) => renderToStaticMarkup(createElement(Router, {
    location: { pathname: '/together', state: { resume } }, navigationType: NavigationType.Push, navigator,
  }, page.render()))
  expect(html()).toContain('Opening the room.')
  expect(html(true)).toContain('Pass to the next seat')
  expect(html(true)).not.toContain(wording)
  page.state = { ...page.state, ...Broken.getDerivedStateFromError(), broken: false }
  expect(html()).toContain('Pass to the next seat')
})

it('the first HTML asks for the next person without any private screen or drawing', () => {
  storage()
  vi.stubGlobal('performance', { getEntriesByType: () => [{ type: 'reload' }] })
  const room = locked()
  const { turn } = readTogether(false)
  const html = () => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Together)))
  for (const [seat, withCoach, ask] of [[1, false, 'Pass to the next seat'], [4, false, 'Pass the laptop to seat 4'], [4, true, 'Pass the laptop to the coach']] as const) {
    saveTogether(room, { ...turn, seat, withCoach })
    const page = html()
    expect(page).toContain(ask)
    expect(page).not.toContain(wording)
    expect(page).not.toMatch(/data-viewer|data-arrow|data-guess|Show it with|path":|guessing/i)
  }
})

it('keeps the turn and completed step without restoring a draft or storing a guess', () => {
  const data = storage()
  const room = locked()
  const turn = { seat: 4, withCoach: false, demo: false, side: '' } as const
  expect(saveTogether(room, turn)).toBe(true)
  data[`duck-draft-${room.id}-round-1-4-example`] = 'unfinished'
  data['duck-draft-alone'] = 'other'
  const back = readTogether(true)
  prepareTogether(back)
  expect(back.turn).toEqual(turn)
  expect(back.room.now).toEqual(room.now)
  expect(back.room.now.reasons[0]?.reason.feel).toBe('guessing')
  expect(viewFor(1, back.room)).toMatchObject({ phase: 'drawing', myReason: { word: 'stay' } })
  expect(viewFor(4, back.room)).toMatchObject({ phase: 'drawing', mine: null })
  expect(JSON.stringify(data)).not.toContain('unfinished')
  expect(data['duck-draft-alone']).toBe('other')
  expect(JSON.parse(data['duck-together']!).room.now.guesses).toEqual([])
  prepareTogether(readTogether(false))
  expect(JSON.stringify(data)).not.toContain(wording)
})

it('restores the reveal, last line, finished card and a new round with empty seats', () => {
  storage()
  const { turn } = readTogether(false)
  const coach = (room: Room, msg: ClientMsg) => {
    const next = apply(room, 'coach', msg, { now: 2000 })
    if ('refused' in next) throw Error(next.refused.why)
    saveTogether(next.room, turn)
    const back = readTogether(true)
    expect(back.room).toEqual(next.room)
    return back.room
  }
  const roundId = seal.roundId
  const shown = coach(locked(), { type: 'reveal', roundId })
  saveTogether(shown, { ...turn, side: 'last' })
  expect(readTogether(true).turn.side).toBe('last')
  coach(shown, { type: 'finish', roundId, who: 'Seat 1', withWhat: 'a drone', when: 'now', skipIf: 'it is gone', leftOpen: true })
  expect(unfinishedTable()).toBe(false)
  const next = coach(shown, { type: 'next', roundId })
  expect(unfinishedTable()).toBe(true)
  expect(next.now.answers).toEqual([])
  expect(next.shown[0]!.answers).toHaveLength(1)
})

it.each(['json', 'season', 'turn', 'reason', 'feel', 'room', 'path', 'kind'])('drops damaged %s before the room opens', damage => {
  const data = storage()
  saveTogether(locked(), readTogether(false).turn)
  const old = JSON.parse(data['duck-together']!)
  if (damage === 'turn') old.turn.seat = 8
  if (damage === 'season') old.season = 'other'
  if (damage === 'reason') old.room.now.reasons = [null]
  if (damage === 'feel') old.room.now.reasons[0].reason.feel = 'maybe'
  if (damage === 'path') old.room.now.answers[0].path[0].x += 10
  if (damage === 'kind') old.room.now.kind = 'gone'
  if (damage === 'room') old.room.now.sceneId = 'gone'
  data['duck-together'] = damage === 'json' ? '{' : JSON.stringify(old)
  const fresh = readTogether(true)
  expect(fresh.notice).toContain('We started a new round')
  expect(fresh.room.phase).toBe('writing')
  prepareTogether(fresh)
  expect(readTogether(true).notice).toBe('')
})

it('reports a failed write and removes a stale round when the quota runs out', () => {
  const data = storage()
  const { room, turn } = readTogether(false)
  expect(saveTogether(room, turn)).toBe(true)
  vi.stubGlobal('sessionStorage', { setItem() { throw Error('full') }, removeItem(key: string) { delete data[key] } })
  expect(saveTogether(locked(), turn)).toBe(false)
  expect(data['duck-together']).toBeUndefined()
})

it('leaves the tour and examples to their own pages with an unfinished round', () => {
  storage()
  saveTogether(locked(), readTogether(false).turn)
  expect(roundQuestion('/', '/judges')).toBeTruthy()
  for (const to of ['/#tour', '/?example=reveal', '/?habit=test&example=other']) {
    expect(roundQuestion(to, '/judges')).toBeNull()
  }
})

it('guards both destinations from judges, story and every other page', () => {
  storage()
  expect(roundQuestion('/together', '/judges')).toBeNull()
  saveTogether(locked(), readTogether(false).turn)
  for (const here of ['/judges', '/story', '/coach', '/']) {
    for (const to of ['/together', '/', '/?habit=test']) expect(roundQuestion(to, here)?.to).toBe(to)
    expect(roundQuestion('/how', here)).toBeNull()
  }
})
