import { expect, it } from 'vitest'
import type { Point } from './types.ts'
import { throughWall } from './walls.ts'

/** Four metres wide and four high. */
const wall = [[{ x: 10, y: 10 }, { x: 14, y: 10 }, { x: 14, y: 14 }, { x: 10, y: 14 }]]
const walk = (...points: [number, number][]) => throughWall(points.map(([x, y]) => ({ x, y })), { size: { w: 30, h: 30 }, walls: wall, places: [] })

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

/** Somebody who writes their own messages. They stand left of a wall that goes from the top of the map to the bottom, and try every chain of
 *  small steps between points a fifth of a metre apart and all whole metres. Gives back the first chain that ends on the other side. */
function sneak(thick: number, dot: Point): Point[] | null {
  const ground = { size: { w: 14, h: 5 }, walls: [[{ x: 6.1, y: -1 }, { x: 6.1 + thick, y: -1 }, { x: 6.1 + thick, y: 6 }, { x: 6.1, y: 6 }]], places: [{ at: { x: 2, y: 2 } }, { at: { x: 12, y: 2 } }] }
  const points: Point[] = []
  for (let x = 4.03; x < 7.6 + thick; x += 0.2) for (let y = 1.03; y < 3; y += 0.2) points.push({ x, y })
  for (let x = 4; x < 8 + thick; x++) for (let y = 1; y < 4; y++) points.push({ x, y })
  for (const x of [6.1, 6.05, 6.1 + thick, 6.15 + thick]) for (const y of [1.5, 2]) points.push({ x, y })
  const seen = new Set<Point>()
  const chains = [[dot]]
  for (let chain = chains.shift(); chain; chain = chains.shift()) {
    const at = chain.at(-1)!
    if (at.x > 6.1 + thick) return chain
    for (const to of points) if (!seen.has(to) && Math.hypot(to.x - at.x, to.y - at.y) <= 1.6 && !throughWall([...chain, to], ground)) {
      seen.add(to)
      chains.push([...chain, to])
    }
  }
  return null
}
const dots = { 'in the open': { x: 4.3, y: 2.2 }, 'on the wall': { x: 6.1, y: 2.2 } }
for (const thick of [0.1, 0.3, 0.45, 0.8, 1.2, 2, 4]) for (const [where, dot] of Object.entries(dots)) {
  it(`no chain of small steps gets through a wall of ${thick} metres, from a dot ${where}`, () => { expect(sneak(thick, dot)).toBeNull() })
}
