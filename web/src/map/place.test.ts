import { expect, it } from 'vitest'
import { bestPlace, overlap, type Box } from './place.ts'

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
