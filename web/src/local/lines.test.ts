import type { Card, Seat, Shown } from '@duck/contracts'
import { expect, it } from 'vitest'
import calls from '../../../content/made-up/called-seat.json' with { type: 'json' }
import { madeUp } from '../content.ts'
import { world } from '../ground.ts'
import { route } from '../map/route.ts'
import { nameAt } from '../reveal/plans.ts'
import { calledSeat, finalLine, landmark, lastLine, playerLine } from './lines.ts'

const count = { hits: 2, rounds: 22, series: 3, from: '2030-05-10', to: '2030-06-10' }
const card: Card = { who: 'Seat 2', withWhat: 'a drone', when: 'before anyone goes in', skipIf: 'you see it is gone', leftOpen: false, early: count, later: count, others: count }
const [scene] = madeUp.scenes
const alive = madeUp.habits.find((h) => h.state === 'alive')!
const dead = madeUp.habits.find((h) => h.state === 'dead')!
const shown = {
  goals: [{ how: 'clear-with-ability' }], reading: { sure: true, goalsMet: [true] }, notes: { spot: scene!.spot }, habit: alive,
  answers: [
    { seat: 1, path: [{ x: 6, y: 6 }, { x: 41, y: 7 }] }, { seat: 2, path: [{ x: 7, y: 21 }, { x: 39, y: 19 }] }, { seat: 3, path: [{ x: 5, y: 29 }], hold: true },
  ],
} as unknown as Shown
const line = (seat: Seat, more: Partial<Card> = {}, habit = alive) => playerLine(seat, { ...card, ...more }, { ...shown, habit }, world.places)

it('the card respects the reveal distance for open ground and nearby places', () => {
  const start = scene!.scene.players.find(p => p.seat === 1)!
  const move = (y: number, label: string) => {
    const path = route(start, { x: 12, y }, world)
    expect(path.length).toBeGreaterThan(1)
    expect(nameAt(path.at(-1)!, world.places)).toBe(label)
    return playerLine(1, { ...card, leftOpen: true }, { ...shown, answers: [{ ...shown.answers[0]!, path }] }, world.places)
  }
  expect(move(51, 'Open ground')).toContain('open ground')
  expect(move(24, 'Open ground')).toContain('open ground')
  expect(move(29, 'Near Home wall')).toBe('Go near Home wall.')
  expect(move(30, 'Home wall')).toBe('Go to Home wall.')
})

it('names the nearest place, worded to fit inside a sentence', () => {
  expect(landmark({ x: 40, y: 20 }, world.places)).toBe('the corner')
  expect(landmark({ x: 13, y: 30 }, world.places)).toBe('Home wall')
})
it('each player gets their own line, with a place in it', () => {
  expect(line(2)).toBe('This is your job. Check the corner with a drone, before anyone goes in. Skip it if you see it is gone.')
  expect(line(1)).toBe('No change for you. Go to Back yard, as you drew it. Seat 2 checks the corner.')
  expect(line(3)).toBe('No change for you. Stay where you start, as you chose. Seat 2 checks the corner.')
  expect(line(4)).toBe('No change for you. No arrow from you in this one. Seat 2 checks the corner.')
})

it.each(calls.cases)('finds the seat, if any, in "$wording"', ({ wording, seat }) => {
  expect(calledSeat(wording)).toBe(seat ?? undefined)
})

it('does not tell the seat the call named that nothing changed for it', () => {
  const passed = {
    ...shown, wording: 'Seat 1, check the corner.', goals: [{ how: 'clear-with-ability', who: 'one' }],
    answers: shown.answers.map(a => a.seat === 2 ? { ...a, stamp: { ability: 'Drone', at: 1 } } : a),
    reading: { sure: true, goalsMet: [true], arrivals: [{ seat: 2, at: 5, cleared: true }] },
  } as unknown as Shown
  const at = (seat: Seat, wording = passed.wording) => playerLine(seat, card, { ...passed, wording }, world.places)
  expect(at(1)).toBe('Go to Back yard, as you drew it. Seat 2 checks the corner.')
  expect(at(1, 'Check the corner.')).toBe('No change for you. Go to Back yard, as you drew it. Seat 2 checks the corner.')
  expect(at(3)).toBe('No change for you. Stay where you start, as you chose. Seat 2 checks the corner.')
})

it('never assigns a job from prose or isolated digits', () => {
  for (const who of ['Seat 1 after seat 2 calls', 'Our opener', 'Seat 12', 'after 3 seconds', '2']) {
    for (const seat of [1, 2, 3, 4, 5] as const) expect(line(seat, { who })).not.toMatch(/this is your job/i)
  }
})
it('a plan left open says so, and a habit that has gone prints its own line with the count and dates', () => {
  expect(finalLine({ ...card, leftOpen: true })).toBe('Still open: nobody has this job.')
  expect(line(1, { leftOpen: true })).toBe('Go to Back yard.')
  expect(line(3, { leftOpen: true })).toBe('Stay where you start.')
  expect(line(4, { leftOpen: true })).toBe('No arrow from you in this one.')
  expect(lastLine(card, { ...dead, later: count }, shown)).toBe('We rarely saw it set from this spot: 2 of 22 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.')
  expect(lastLine({ ...card, leftOpen: true }, dead, shown)).toContain('Still open: nobody has this job. We rarely saw it')
  expect(line(1, {}, dead)).toBe('Skip the check at the corner unless you see it. Go to Back yard, as you drew it.')
  expect(lastLine(card, alive, shown)).toBe('Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is gone.')
})

it('never sends a player to the job somebody else has, and never to a check the notes say to skip', () => {
  const both = { ...shown, answers: ([1, 2] as const).map((seat) => ({ ...shown.answers[1]!, seat })) }
  const at = (seat: Seat, habit = alive) => playerLine(seat, card, { ...both, habit }, world.places)
  expect(at(1)).toBe('You drew the corner. Leave the check to Seat 2.')
  expect(at(2)).toContain('This is your job.')
  expect(at(1, dead)).toBe('You drew the corner. Skip that check unless you see it.')
})
