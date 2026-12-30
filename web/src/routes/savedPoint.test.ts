import { expect, it } from 'vitest'
import type { Draft } from '@duck/contracts'
import { otherPoint } from './Saved.tsx'

const drone = (end: number, at: number, endLevel = 0) => ({ path: [{ x: 7, y: 21 }, { x: end, y: 21 }], leaveAt: 0, endLevel, stamp: { ability: 'Drone', at } }) as Draft

it('compares where a tool was used on the map, not how far along each path', () => {
  expect(otherPoint(drone(47, 0.8), drone(71, 0.5))).toBe(false)
  expect(otherPoint(drone(47, 0.8), drone(71, 0.8))).toBe(true)
  expect(otherPoint(drone(15, 0.5), drone(15, 0.55))).toBe(true)
  expect(otherPoint(drone(47, 0.8), drone(47, 0.8, 1))).toBe(true)
  expect(otherPoint({ ...drone(47, 0.8), stamp: null }, drone(47, 0.8))).toBe(false)
})
