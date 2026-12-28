import type { Draft, Shown } from '@duck/contracts'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { lastAction, LastLine } from '../ui/CoachForms.tsx'
import { GOALS } from '../ui/words.ts'
import { closeCall } from '../reveal/closeCall.ts'
import { goalLine } from '../reveal/say.ts'
import { goalResult } from './lines.ts'
import { packRoom, unpackRoom } from './pack.ts'
import { roomLine } from './useSeen.ts'
import { apply, newRoom, SEATS, viewFor } from './room.ts'
import cases from './goal-cases.json'

const finish = { type: 'finish', roundId: 'round-1', who: 'Seat 2', withWhat: 'a drone', when: 'now', skipIf: 'their box is gone', leftOpen: false } as const
const form = (shown: Shown) => render(<MemoryRouter><LastLine world={madeUp.world} slot="test" shown={shown}
  busy={false} fault={null} onGo={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)

it.each(cases.cases)('shared goals $goals with $count answers and $first', row => {
  expect(cases.madeUp).toBe(true)
  const room = newRoom(madeUp, { revealAfter: 0, sceneId: row.scene })
  room.phase = 'drawing'
  room.now.goals = row.goals.map(how => GOALS.find(g => g.goal.how === how)!.goal)
  const scene = madeUp.scenes.find(r => r.scene.id === room.now.sceneId)!.scene
  for (const seat of SEATS.slice(0, row.count)) {
    const start = scene.players.find(p => p.seat === seat)!
    const walk = row.walks?.[seat - 1]
    const stay = row.walks ? !walk : seat !== 1 || row.first === 'stay'
    const place = row.first === 'clear' ? 'The corner' : 'Back yard'
    const path = stay ? [{ x: start.x, y: start.y }] : madeUp.places[scene.id]!.find(p => p.name === (walk?.place ?? place))!.routeFrom[seat]
    const draft: Draft = { path, ...(stay && { hold: true }), leaveAt: walk?.leave ?? 0, endLevel: start.level,
      stamp: !stay && row.first === 'clear' ? { ability: 'Drone', at: 1 } : null }
    room.now.answers.push({ ...draft, seat, roundId: room.now.id })
  }
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in result) throw Error(result.refused.why)
  const shown = result.room.shown[0]!
  const { status, reason } = goalResult(shown)
  expect(status).toBe(row.result)
  expect(status === 'uncertain' && !reason ? closeCall(shown) + ' So we do not score it.' : goalLine(shown)).toBe(row.line)
  const open = row.result === 'missed' || row.canAssign === false
  expect(lastAction(shown)).toBe(open ? 'Finish with these words' : 'Write the last line')
  expect(lastAction(shown, true)).toBe(row.result === 'met' ? 'Write the last line' : 'Finish with these words')
  const done = apply(result.room, 'coach', { ...finish, who: row.walks ? 'Seat 3' : finish.who }, { now: 2 })
  if (row.canAssign === false) {
    const page = form(shown).replace(/<[^>]+>/g, '')
    expect(page).not.toContain('Which seat?')
    expect(page).toContain('Finish with these words')
    expect(page).toContain('Use this card the day before. Keep it out of the match.')
    expect(done).toHaveProperty('refused.field', 'leftOpen')
    expect(apply(result.room, 'coach', { ...finish, leftOpen: true }, { now: 2 })).toHaveProperty('room.card.leftOpen', true)
    return
  }
  expect('refused' in done).toBe(row.result === 'missed')
  if (row.result === 'met' && row.first !== 'clear') {
    if ('refused' in done) throw Error(done.refused.why)
    const old = unpackRoom(packRoom(done.room), madeUp)
    expect(viewFor('coach', old)).toMatchObject({ line: 'The coach chose Seat 2. Seat 2 checks it with a drone, now. Skip it if their box is gone.' })
    expect(viewFor(2, old)).toMatchObject({ mine: expect.stringContaining('This is your job.') })
    const html = form(shown)
    expect(html).not.toMatch(/Who checks|Which seat|With what|a drone|Skip it if/)
    expect(html).toContain(row.first === 'stay' ? 'Nobody uses an ability here' : 'Everybody goes around it')
    expect(html).toContain('Give one player the job')
    expect(html).toContain('Change this if')
    const plan = { ...finish, who: 'Everyone', withWhat: row.first === 'stay' ? 'no ability here' : 'a way around' }
    expect(apply(result.room, 'coach', plan, { now: 2 })).toHaveProperty('room.phase', 'finished')
    const other = row.first === 'stay' ? 'a way around' : 'no ability here'
    for (const change of [{ when: ' ' }, { skipIf: ' ' }, { withWhat: 'a drone' }, { withWhat: other }]) {
      expect(apply(result.room, 'coach', { ...plan, ...change }, { now: 2 })).toHaveProperty('refused')
    }
  }
  if (row.result === 'uncertain') {
    expect(form(shown)).toContain(row.line)
    expect(form(shown)).toContain('Which seat?')
    expect(form(shown)).not.toContain('Who checks it?')
    if ('refused' in done) throw Error(done.refused.why)
    for (const role of ['screen', 'coach', 1] as const) {
      const view = viewFor(role, done.room)
      expect(view).toMatchObject({ line: expect.stringContaining(row.line) })
      expect(view).toMatchObject({ line: expect.stringContaining('The coach chose Seat 2.') })
    }
  }
})

it('keeps the coach choice on a live screen without the round', () => {
  const { early, later, others } = madeUp.habits[0]!
  const card = { ...finish, early, later, others, who: "Coach's pick: Seat 2" }
  const line = 'The coach read it this way. Nobody cleared it. Our reading was too close to call. The coach chose Seat 2. Seat 2 checks it with a drone, now. Skip it if their box is gone.'
  expect(roomLine({ line, card })).toBe(line)
})

it('suggests only the one seat that cleared, even from outside the spot', () => {
  const room = newRoom(madeUp, { sceneId: 'pond-1', revealAfter: 0 })
  room.phase = 'drawing'
  room.now.goals = [GOALS[0]!.goal]
  room.now.answers = [{ seat: 1, roundId: room.now.id, leaveAt: 0, endLevel: 0, stamp: { ability: 'Drone', at: 1 },
    path: [{ x: 6, y: 6 }, { x: 21, y: 11 }, { x: 25, y: 15 }, { x: 34.8, y: 19.3 }] }]
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in result) throw Error(result.refused.why)
  const shown = result.room.shown[0]!
  expect(shown.reading.arrivals).toMatchObject([{ seat: 1, cleared: true }])
  expect(shown.reading.seats).toEqual([])
  expect(form(shown).match(/<input[^>]*-who[^>]*>/)?.[0]).toContain('value="Seat 1"')
})
