import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { bestPlace, gather, overlap, type Box } from './place.ts'

const box = (x: number, y: number, w = 4, h = 2): Box => ({ x, y, w, h })
const world = { w: 76, h: 52 }

it('measures the shared area of two boxes', () => {
  expect(overlap(box(10, 10), box(10, 10))).toBe(8)
  expect(overlap(box(10, 10), box(12, 10))).toBe(4)
  expect(overlap(box(10, 10), box(14, 10))).toBe(0)
})
it('takes the first free place', () => {
  expect(bestPlace([box(10, 10), box(20, 10), box(30, 10)], [box(11, 10)], world)).toEqual(box(20, 10))
})
it('takes the place with the least overlap when none is free', () => {
  expect(bestPlace([box(10, 10), box(20, 10)], [box(10, 10), box(23, 10)], world)).toEqual(box(20, 10))
})
it('never leaves the map', () => {
  const b = bestPlace([box(-3, 60)], [], world)
  expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0)
  expect(b.y + b.h / 2).toBeLessThanOrEqual(52)
})
it('puts diamonds that would touch together, and loses no round', () => {
  const cells = madeUp.habits[0]!.cells
  const all = cells.reduce((s, c) => s + c.count, 0)
  for (const r of [0.1, 2.5, 4.6, 20]) {
    const seen = gather(cells, r)
    expect(seen.reduce((s, c) => s + c.count, 0)).toBe(all)
    for (const a of seen) for (const b of seen) if (a !== b) expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(2 * r)
  }
  expect(gather(cells, 0.1)).toHaveLength(cells.length)
  expect(gather([{ x: 0, y: 0, count: 3 }, { x: 4, y: 0, count: 1 }], 3)).toEqual([{ x: 1, y: 0, count: 4 }])
})
