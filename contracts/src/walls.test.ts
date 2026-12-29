import { expect, it } from 'vitest'
import { throughWall } from './walls.ts'

/** Four metres wide and four high. */
const wall = [[{ x: 10, y: 10 }, { x: 14, y: 10 }, { x: 14, y: 14 }, { x: 10, y: 14 }]]
const walk = (...points: [number, number][]) => throughWall(points.map(([x, y]) => ({ x, y })), wall)

it('stops a step through a wall, into it and through its corner', () => {
  expect(walk([5, 12], [20, 12])).toBe(true)
  expect(walk([5, 12], [12, 12])).toBe(true)
  expect(walk([8.5, 12.5], [12.5, 8.5])).toBe(true)
  expect(walk([5, 5], [5, 12], [20, 12])).toBe(true) // also when it is not the first step
})
it('lets a player come up to a wall, walk along it, touch its corner and go around it', () => {
  expect(walk([5, 12], [9.99, 12])).toBe(false)
  expect(walk([20, 12], [14, 12])).toBe(false)
  expect(walk([9.99, 5], [9.99, 20])).toBe(false)
  expect(walk([8, 11.9], [11.9, 8])).toBe(false) // just past the corner
  expect(walk([5, 12], [9.5, 9.5], [15, 9.5], [20, 12])).toBe(false)
  expect(walk([12, 12])).toBe(false) // staying put
})
it('lets a player who stands at a wall leave it the way the page draws it, and no further', () => {
  expect(walk([10.2, 12.3], [9.95, 12.3])).toBe(false) // a hop into the open
  expect(walk([10.2, 12.3], [10.6, 12.3])).toBe(true) // the same hop, deeper in
  expect(walk([10.4, 9.6], [9, 11])).toBe(false) // from the list: whole metres (10, 10) and (9, 11), and nothing in between
  expect(walk([10.2, 12.3], [5, 12.3])).toBe(true)
})
