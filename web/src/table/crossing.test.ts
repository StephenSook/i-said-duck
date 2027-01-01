import type { Answer, Point } from '@duck/contracts'
import { metresToSpot, random, readArrows, timing } from '@duck/reader'
import { expect, it } from 'vitest'
import cases from '../../../reader/cases/shared/round.json'
import { madeUp } from '../content.ts'
import { hitsWall } from '../map/route.ts'
import { position } from './model.ts'

const record = madeUp.scenes.find(r => r.scene.id === cases.scene)!
const point = (xy: number[]) => ({ x: xy[0]!, y: xy[1]! })
const walk = (path: Point[]): Answer => ({ path, leaveAt: cases.crossing.leaveAt, seat: 2, roundId: 'round-1', stamp: null, endLevel: 0 })
const blocked = (path: Point[]) => path.some((b, i) => i > 0 && hitsWall(path[i - 1]!, b, madeUp.world.walls))

it('finds a short crossing between samples and isolated corner touches', () => {
  const c = cases.crossing
  const path = c.path.map(point)
  for (const route of [path, [...path.slice(0, 2), point(c.insert), path[2]!]]) {
    const result = readArrows([walk(route)], record.spot, [], record.entryAt)
    expect(blocked(route)).toBe(false)
    expect(result.arrivals[0]!.at).toBeCloseTo(c.arrival, 5)
    expect(result.uncoveredFor).toBeCloseTo(c.open, 5)
  }
  const square = [[0, 0], [2, 0], [2, 2], [0, 2]].map(point)
  expect(metresToSpot([[-1, 1], [1, -1]].map(point), square)).toBeCloseTo(Math.SQRT2)
  expect(metresToSpot([[-1, 0], [3, 0]].map(point), square)).toBe(1)
})

it('preserves arrival, open time, walls and every second across 3000 splits', () => {
  const next = random(772)
  const pick = () => ({ x: next() * 60, y: next() * 40 })
  for (let i = 0; i < 3000; i++) {
    const [a, b, c] = [pick(), pick(), pick()]
    const t = next()
    const p = walk([a, b, c])
    const q = walk([a, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, b, c])
    expect(blocked(p.path)).toBe(blocked(q.path))
    const original = timing([p], record.spot, record.entryAt)
    const divided = timing([q], record.spot, record.entryAt)
    expect(divided.uncoveredFor).toBeCloseTo(original.uncoveredFor, 8)
    expect(divided.arrivals[0]!.at ?? -1).toBeCloseTo(original.arrivals[0]!.at ?? -1, 8)
    for (const grow of [-1, 1]) {
      const distance = metresToSpot(p.path, record.spot, grow)
      const other = metresToSpot(q.path, record.spot, grow)
      if (distance === null) expect(other).toBeNull()
      else expect(other).toBeCloseTo(distance, 8)
    }
    for (let second = 0; second <= 32; second++) {
      const u = position(p, second, original.arrivals[0]!.at)
      const v = position(q, second, divided.arrivals[0]!.at)
      if (Math.hypot(u.x - v.x, u.y - v.y) > 1e-8) throw Error(`Split ${i} at ${second}`)
    }
    if (i % 100 === 0) {
      const read = (answer: Answer) => readArrows([answer], record.spot, [], record.entryAt)
      const result = read(p)
      const split = read(q)
      expect(split.sure).toBe(result.sure)
    }
  }
}, 30000)
