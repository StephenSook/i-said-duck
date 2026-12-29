import { readFileSync, writeFileSync } from 'node:fs'
import constants from '@duck/contracts/constants.json'
import pond from '../../../content/made-up/world.json'
import type { Point } from '@duck/contracts'
import { expect, it } from 'vitest'
import { orchard, p, sheds } from './orchard.fixture.ts'
import { hitsWall, touchesWall, type World } from './route.ts'
import { stoppedShort } from './stoppedShort.ts'
import { follow } from './follow.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const metresPerPixel = 1 / 2.7 // 390 px phone with margins
it.each([0, 4, 8, 12])('keeps up with 220 drags up to %i pixels off', pixels => {
  let seed = 27122026
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const times = []
  let short = 0, crossed = 0
  for (let i = 0; i < 220; i++) {
    const { x, y, door } = sheds[i % 6]!
    const offset = [5, 9, 22, 26, 30][Math.floor(random() * 5)]!
    const edge = y + (offset > 10 ? 36 - door : 23)
    const left = x + offset - 1.5, right = left + 4
    const turns = [p(left, edge - 8 - random() * 10), p(left, edge + 1), p(right, edge + 1), p(right, edge - 8 - random() * 10)]
    if (random() < 0.5) turns.reverse()
    let stroke = { path: [turns[0]!], strokes: [0] }
    for (let j = 1; j < turns.length; j++) {
      const a = turns[j - 1]!, b = turns[j]!
      const steps = Math.ceil(distance(a, b) / 1.2)
      for (let k = 1; k <= steps; k++) {
        const angle = random() * Math.PI * 2
        const error = random() * pixels * metresPerPixel
        const finger = p(a.x + (b.x - a.x) * k / steps + Math.cos(angle) * error, a.y + (b.y - a.y) * k / steps + Math.sin(angle) * error)
        const before = performance.now()
        stroke = follow(stroke, finger, metresPerPixel, orchard, times.length)
        times.push(performance.now() - before)
      }
    }
    const { path, strokes } = stroke
    expect(strokes).toHaveLength(path.length)
    expect(strokes.every((n, j) => !j || n >= strokes[j - 1]!)).toBe(true)
    if (distance(path.at(-1)!, turns.at(-1)!) > 5) short++
    if (path.some((b, j) => j && (hitsWall(path[j - 1]!, b, orchard.walls) || touchesWall(path[j - 1]!, b, orchard.walls)))) crossed++
  }
  const p95 = times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]!
  console.log({ pixels, short, crossed, moves: times.length, p95 })
  expect(crossed).toBe(0)
  expect(short).toBeLessThanOrEqual(220 * 0.03)
  expect(p95).toBeLessThan(4)
})

it('walks around the tip, but never takes a long way into the next aisle', () => {
  const draw = (from: Point, to: Point, scale = metresPerPixel) => follow({ path: [from], strokes: [0] }, to, scale, orchard, 21)
  const start = p(12, 15)
  const round = draw(p(12, 29), p(15, 29), 0)
  expect(round.path.length).toBeGreaterThan(2)
  expect(round.path.at(-1)).toEqual(p(15, 29))
  expect(round.strokes).toHaveLength(round.path.length)
  expect(round.strokes.at(-1)).toBe(21)
  expect(draw(start, p(15, 15)).path).toEqual([start])
  const snap = draw(start, p(13.9, 17)).path.at(-1)!
  expect(snap.x).toBeLessThan(13)
  expect(snap.y).toBeCloseTo(17)
  expect(draw(start, p(13.9, 17), 0.02).path).toEqual([start])
})

it('limits a wall snap to five metres even on a small screen', () => {
  const world = { ...orchard, walls: [[p(10, 10), p(30, 10), p(30, 30), p(10, 30)]] }
  const stroke = { path: [p(8, 20)], strokes: [0] }
  expect(follow(stroke, p(14, 20), 1, world, 1).path.at(-1)!.x).toBeCloseTo(9.95)
  expect(follow(stroke, p(16, 20), 1, world, 1)).toBe(stroke)
})

it('takes a long tap through several doors without cutting through any wall', () => {
  const target = p(105, 90)
  const { path } = follow({ path: [p(12, 20)], strokes: [0] }, target, 0, orchard, 0)
  expect(path.at(-1)).toEqual(target)
  expect(path.some((q, i) => i && touchesWall(path[i - 1]!, q, orchard.walls))).toBe(false)
})

// Real players stand against walls. Their start can lie exactly on a wall's face or corner.
it.each([
  ['the left face', p(13, 15), [p(12, 16), p(12, 25)]],
  ['the right face', p(14, 20), [p(15, 19), p(15, 12)]],
  ['the left face, along the wall', p(13, 15), [p(13, 18), p(13, 21)]],
  ['the left face, round the tip', p(13, 24), [p(12.5, 28), p(13.5, 30), p(15, 29)]],
] as const)('leaves a start on %s', (_, start, fingers) => {
  const { path } = fingers.reduce((s, q, i) => follow(s, q, metresPerPixel, orchard, i), { path: [start], strokes: [0] } as { path: Point[]; strokes: number[] })
  expect(path[0]).toEqual(start)
  expect(distance(path.at(-1)!, fingers.at(-1)!)).toBeLessThan(0.1)
  expect(path.some((q, i) => i && hitsWall(path[i - 1]!, q, orchard.walls))).toBe(false)
})

it('keeps only as many safe points as fit, even when time goes backwards', () => {
  const stroke = { path: Array<Point>(constants.maxPoints - 1).fill(p(12, 29)), strokes: Array<number>(constants.maxPoints - 1).fill(50) }
  const capped = follow(stroke, p(15, 29), metresPerPixel, orchard, 40)
  expect(capped.path).toHaveLength(constants.maxPoints)
  expect(capped.strokes).toHaveLength(constants.maxPoints)
  expect(capped.strokes.at(-1)).toBe(50)
  expect(touchesWall(stroke.path.at(-1)!, capped.path.at(-1)!, orchard.walls)).toBe(false)
  expect(follow(capped, p(16, 31), metresPerPixel, orchard, 60)).toBe(capped)
})

it('agrees with the shared phone cases', () => {
  const example = (world: World, start: Point, fingers: Point[], scale = metresPerPixel) => {
    const { path } = fingers.reduce((s, q, i) => follow(s, q, scale, world, i), { path: [start], strokes: [0] })
    // Only the first step may touch, when the player stands on a wall's face.
    expect(path.some((b, j) => j && (j > 1 ? touchesWall : hitsWall)(path[j - 1]!, b, world.walls))).toBe(false)
    return { map: world.name, start, fingers, metresPerPixel: scale, expected: path }
  }
  const cases = [
    example(pond, p(6, 6), [p(6.1, 6), p(12, 8), p(20, 11), p(27, 16)]),
    example(pond, p(24, 10), [p(26, 11), p(26, 13), p(33, 12)], 0.2),
    example(pond, p(24, 2), [p(33, 2), p(28, 3)], 0.1),
    example(orchard, p(12, 15), [p(15, 15), p(13.9, 17), p(12, 29), p(15, 29), p(15, 18)]),
    example(orchard, p(25, 39), [p(28, 39), p(32, 40)]),
    example(orchard, p(12, 15), [p(13.9, 17), p(12, 25)], 0.02),
    example(orchard, p(13, 24), [p(12.5, 28), p(13.5, 30), p(15, 29)]),
    example(orchard, p(14, 20), [p(15, 19), p(15, 12)]),
  ]
  const file = new URL('../../../content/made-up/follow-cases.json', import.meta.url)
  const lift = (end: Point, finger: Point, expected: boolean, full = false) => ({ end, finger, full, expected })
  const lifts = [
    lift(p(24, 2), p(33, 2), true),
    lift(p(24, 2), p(24, 2), false),
    lift(p(24, 2), p(21.01, 2), false),
    lift(p(24, 2), p(21, 2), false),
    lift(p(24, 2), p(20.99, 2), true),
    lift(p(24, 2), p(21.8, 4.2), true),
    lift(p(24, 2), p(33, -1), false),
    lift(p(24, 2), p(28, 2), false),
    lift(p(24, 2), p(32, 2), false),
    lift(p(24, 2), p(33, 2), false, true),
  ]
  const sample = { madeUp: true, cases, lifts }
  if (process.env.WRITE_FOLLOW_CASES === '1') writeFileSync(file, JSON.stringify(sample, null, 2) + '\n')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(sample)
  for (const { end, finger, full, expected } of lifts) {
    const path = Array<Point>(full ? constants.maxPoints : 1).fill(end)
    expect(stoppedShort(path, finger, pond), JSON.stringify(finger)).toBe(expected)
  }
})
