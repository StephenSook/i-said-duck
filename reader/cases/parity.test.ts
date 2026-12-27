import type { Answer, Goal, Point, Seat } from '@duck/contracts'
import C from '@duck/contracts/constants.json' with { type: 'json' }
import { afterAll, expect, it } from 'vitest'
import { readArrows } from '../ts/read.ts'
import * as plain from './plain-read.ts'

const seed = 20261227
const total = process.env.READER_LONG === '1' ? 200_000 : 5000
const goals: Goal[] = (['one', 'any'] as const).flatMap(who =>
  (['ignore', 'go-around', 'clear-with-ability'] as const).map(how => ({
    who, how, grade: who === 'one' ? 'best' : 'fine',
  })))
const point = (x: number, y: number) => ({ x, y })
const box = [point(0, -3), point(6, -3), point(6, 3), point(0, 3)]
const seats: Seat[] = [5, 2, 3, 1, 4]

function drawing(index: number) {
  const next = plain.random(seed + index)
  const pick = (n: number) => Math.floor(next() * n)
  const spotLevel = pick(3)
  const arrow = (seat: Seat, path: Point[]): Answer => ({
    seat, roundId: 'practice', path, leaveAt: 0, endLevel: spotLevel, stamp: null,
  })
  const options = { spotLevel }
  // Returning along the last leg makes a shake both shorten the walk and move the tip
  // toward the spot. Both slack checks agree, but the shakes can still tip the vote.
  if (index % 16 === 0) {
    const start = 65 + next() * 80
    const offset = (1.02 + next() * 0.22) * (pick(2) ? 1 : -1)
    const seat = seats[pick(5)]!
    const answers = seats.map(s => arrow(s, s === seat
      ? [point(start, -6), point(-2, -6), point(-2, 0), point(1.5, 0)] : []))
    if (index % 32 === 0) answers.find(a => a.seat !== seat)!.path = [point(3, 0)]
    return { madeUp: true, answers, spot: box, deadline: (start + 10 + offset) / C.runSpeed, options, turn: true }
  }

  const thin = [point(0, -3), point(next() / 100, 0), point(0, 3)]
  const notch = [...box.slice(0, 3), point(1, 1), box[3]!]
  const spot = [box, thin, notch][pick(3)]!
  const mixed = index % 8 === 1
  const points = 1 + ((index + Math.floor(index / C.maxPoints)) % C.maxPoints)
  const answers = seats.map((seat, i) => {
    const y = next() * 4 - 2
    const start = point(-5 - next() * 20, y)
    const n = mixed ? 2 + pick(6) : i ? pick(7) : points
    const path = Array.from({ length: n }, (_, j) => {
      const t = j / Math.max(1, n - 1)
      if (mixed && j) return point(next() * 18 - 9, next() * 14 - 7)
      return point(start.x * (1 - t), y + Math.sin(t * 7) * next() * 0.1)
    })
    if (n > 1) path[n - 1] = point(mixed ? next() * 14 - 5 : (next() - 0.5) * C.fingerWidth, y)
    if (index % 500 === 99 && !i) path[n - 1] = point(4, 0)
    if (n > 2 && pick(2)) path[1] = path[0]!
    const a = arrow(seat, path)
    if (i || mixed) {
      if (pick(4) === 0) a.endLevel++
      if (pick(5) === 0) a.path = [start, start]
      if (pick(4) === 0) { a.path = [start]; a.hold = true }
      else a.leaveAt = mixed ? next() * 6 : 20
    }
    if (pick(3) === 0) a.stamp = { ability: 'Flash', at: [0, 1, next()][pick(3)]! }
    return a
  })
  if (mixed && pick(4) === 0) answers.length = pick(5)
  const first = answers[0]
  if (!first) return { madeUp: true, answers, spot, deadline: 0, options, turn: false }
  const metres = plain.metresToSpot(first.path, spot)
  const deadline = metres !== null && pick(2) ? first.leaveAt + metres / C.runSpeed : 7
  return { madeUp: true, answers, spot, deadline, options, turn: false }
}

it('keeps the old walk beyond map limits and on repeated vertices', () => {
  const { answers, options } = drawing(0)
  const moving = answers.find(a => a.path.length > 1)!
  moving.path[0]!.x = 1100
  const spot = [...box, box[0]!]
  const deadline = 1108.9 / C.runSpeed
  expect(readArrows(answers, spot, goals, deadline, options))
    .toEqual(plain.readArrows(answers, spot, goals, deadline, options))
})

it('compares all five full paths, including a pass through the spot', () => {
  const { answers, options } = drawing(0)
  for (const a of answers) {
    a.path = Array.from({ length: C.maxPoints }, (_, i) =>
      point(-25 + i / 15, (a.seat - 3) * 2 + Math.sin(i / 80)))
  }
  expect(readArrows(answers, box, goals, 8, options)).toEqual(plain.readArrows(answers, box, goals, 8, options))
})

it('keeps the old rounding when the smallest step can shift by a whole metre', () => {
  const spot = [point(0.8, -3), point(6, -3), point(6, 3), point(0.8, 3)]
  const answers: Answer[] = [
    [point(80.8, -6), point(-1.2, -6), point(-1.2, 0), point(2.3, 0)],
    [point(3, 0)],
    [point(0, 0), point(Number.MIN_VALUE, 0)],
  ].map((path, i) => ({
    madeUp: true, roundId: 'practice', seat: (i + 1) as Seat, path, stamp: null, leaveAt: 0, endLevel: 0,
  }))
  const deadline = (90 + 1079 / 1000) / C.runSpeed
  expect(readArrows(answers, spot, [], deadline)).toEqual(plain.readArrows(answers, spot, [], deadline))
})

let compared = 0, close = 0, shakeOnly = 0
it.each(Array.from({ length: total / 100 }, (_, i) => i * 100))('matches the plain reader from case %i', start => {
  for (let i = start; i < start + 100; i++) {
    const { answers, spot, deadline, options, turn } = drawing(i)
    const expected = plain.readArrows(answers, spot, goals, deadline, options)
    if (!expected.sure) {
      close++
      if (turn) shakeOnly++
    }
    expect(readArrows(answers, spot, goals, deadline, options), 'case ' + i).toEqual(expected)
    compared++
  }
})

afterAll(() => {
  expect(compared).toBe(total)
  process.stdout.write(JSON.stringify({ madeUp: true, seed, compared, close, shakeOnly }) + '\n')
  expect(close).toBeGreaterThanOrEqual(1000)
  expect(shakeOnly).toBeGreaterThanOrEqual(total === 5000 ? 1 : 1000)
})
