import type { Draft, Shown } from '@duck/contracts'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { LastLine } from '../ui/CoachForms.tsx'
import { GOALS } from '../ui/words.ts'
import { goalLine } from '../reveal/say.ts'
import { apply, newRoom, SEATS, viewFor } from './room.ts'
import cases from './goal-cases.json'

const finish = { type: 'finish', roundId: 'round-1', who: 'Seat 2', withWhat: 'a drone', when: 'now', skipIf: 'their box is gone', leftOpen: false } as const
const form = (shown: Shown) => render(<MemoryRouter><LastLine world={madeUp.world} slot="test" shown={shown}
  busy={false} fault={null} onGo={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)

it.each(cases.cases)('shared goals $goals with $count answers and $first', row => {
  expect(cases.madeUp).toBe(true)
  const room = newRoom(madeUp, { revealAfter: 0 })
  room.phase = 'drawing'
  room.now.goals = row.goals.map(how => GOALS.find(g => g.goal.how === how)!.goal)
  const scene = madeUp.scenes[0]!.scene
  for (const seat of SEATS.slice(0, row.count)) {
    const start = scene.players.find(p => p.seat === seat)!
    const stay = seat !== 1 || row.first === 'stay'
    const place = row.first === 'clear' ? 'The corner' : 'Back yard'
    const path = stay ? [start] : madeUp.places[scene.id]!.find(p => p.name === place)!.routeFrom[seat]
    const draft: Draft = { path, ...(stay && { hold: true }), leaveAt: 0, endLevel: start.level,
      stamp: !stay && row.first === 'clear' ? { ability: 'Drone', at: 1 } : null }
    room.now.answers.push({ ...draft, seat, roundId: room.now.id })
  }
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in result) throw Error(result.refused.why)
  const shown = result.room.shown[0]!
  expect(goalLine(shown)).toBe(row.line)
  const done = apply(result.room, 'coach', finish, { now: 2 })
  expect('refused' in done).toBe(row.result === 'missed')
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
