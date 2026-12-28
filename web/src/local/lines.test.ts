import type { Card, Seat, Shown } from '@duck/contracts'
import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { world } from '../ground.ts'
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

it('names the nearest place, worded to fit inside a sentence', () => {
  expect(landmark({ x: 40, y: 20 }, world.places)).toBe('the corner')
  expect(landmark({ x: 13, y: 30 }, world.places)).toBe('Home wall')
})
it('each player gets their own line, with a place in it', () => {
  expect(line(2)).toBe('This is your job. Check the corner with a drone, before anyone goes in. Skip it if you see it is gone.')
  expect(line(1)).toBe('No change for you. Go to Back yard, as you drew it. Seat 2 checks the corner.')
  expect(line(3)).toBe('No change for you. Stay where you start, as you chose. Seat 2 checks the corner.')
  expect(line(4)).toBe('No change for you. You did not draw this one. Seat 2 checks the corner.')
})
it.each<[string, Seat]>([
  ['Seat 2, clear the alarm box before we go in.', 2], ['Somebody, or seat 4, clear it.', 4], ['Clear it, Seat 5', 5],
  ['Seat 2, clear it. Then seat 2 stays.', 2], ['Seat 2, wait 2 seconds, then clear it.', 2], ['Seat 2, 3 seconds after me, clear it.', 2],
])('finds the one seat named in "%s"', (wording, seat) => expect(calledSeat(wording)).toBe(seat))

it.each([
  'Somebody clear the alarm box before we go in.', 'Wait 2 seconds.', 'Seat 2 meters back.', 'Seat 2 metres back.', 'Seat 2m back.',
  'Seat 2.5 back.', 'Seat two, clear it.', 'SEAT 2, clear it.', 'Player 2, clear it.', 'Backseat 2 clears it.', 'Seat 12, clear it.', 'Seat 6, clear it.',
  'Seat 2 and seat 3, clear it.', 'Seats 2 and 3, clear it.', 'Seat 2 and 3, clear it.', 'Seat 2 or 3 clears it.', 'Seat 1, 2 and 4 go.',
  'Seat 2/3 clears it.', 'Seat 2-3 clear it.', 'Seat 1 waits. Seats 3 and 4 go.',
])('finds no one seat in "%s"', (wording) => expect(calledSeat(wording)).toBeUndefined())

it('does not tell the seat the call named that nothing changed for it', () => {
  const passed = {
    ...shown, wording: 'Seat 1, check the corner.', goals: [{ how: 'clear-with-ability', who: 'one' }],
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
  expect(line(1, { leftOpen: true })).toBe('Nobody has the job at the corner yet. Go to Back yard, as you drew it.')
  expect(lastLine(card, { ...dead, later: count }, shown)).toBe('We rarely saw it set from this spot: 2 of 22 rounds, May 10, 2030 to Jun 10, 2030. Skip this check unless you see it.')
  expect(lastLine({ ...card, leftOpen: true }, dead, shown)).toContain('We rarely saw it')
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
