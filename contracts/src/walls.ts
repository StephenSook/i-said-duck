// The one rule about arrows and walls. Solo and the room server both use it, so they always say the same.
import type { Point } from './types.ts'

/** What the rule needs to know about a map. */
export type Ground = { size: { w: number; h: number }; walls: Point[][]; places: { at: Point }[] }

const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const crosses = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) > 0 !== side(a, b, d) > 0 && side(c, d, a) > 0 !== side(c, d, b) > 0

export function insideWall(p: Point, wall: Point[]): boolean {
  let inside = false
  wall.forEach((a, i) => {
    const b = wall[(i + 1) % wall.length]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  })
  return inside
}

export function hitsWall(a: Point, b: Point, walls: Point[][]): boolean {
  return walls.some((w) => insideWall(b, w) || w.some((c, i) => crosses(a, b, c, w[(i + 1) % w.length]!)))
}

export const inWorld = (p: Point, { size }: Pick<Ground, 'size'>) => p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h

// Unlike stored paths, new bends must not even graze a corner or run along an edge.
export function touchesWall(a: Point, b: Point, walls: Point[][]): boolean {
  return walls.some(wall => insideWall(b, wall) || wall.some((c, i) => touchesEdge(a, b, c, wall[(i + 1) % wall.length]!)))
}

export function touchesEdge(a: Point, b: Point, c: Point, d: Point) {
  return Math.max(a.x, b.x) >= Math.min(c.x, d.x) && Math.min(a.x, b.x) <= Math.max(c.x, d.x)
    && Math.max(a.y, b.y) >= Math.min(c.y, d.y) && Math.min(a.y, b.y) <= Math.max(c.y, d.y)
    && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
// Project onto nearby faces, just clear of the wall. Try the closest reachable one first.
export function beside(p: Point, world: Pick<Ground, 'size' | 'walls'>, radius: number) {
  const options: Point[] = []
  for (const wall of world.walls) wall.forEach((a, i) => {
    const b = wall[(i + 1) % wall.length]!
    const dx = b.x - a.x, dy = b.y - a.y
    const length = Math.hypot(dx, dy)
    if (!length) return
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)))
    const x = a.x + t * dx, y = a.y + t * dy
    if (Math.hypot(x - p.x, y - p.y) > radius) return
    for (const offset of [-0.05, 0.05]) {
      const q = { x: x + offset * dy / length, y: y - offset * dx / length }
      if (inWorld(q, world) && apart(q, p) <= radius && !touchesWall(q, q, world.walls)) options.push(q)
    }
  })
  return options.sort((a, b) => apart(a, p) - apart(b, p))
}

/** How far the page moves a player who stands right on a wall, so that they can leave it. */
export const HOP = 0.5
const whole = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) })
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y

/** Does this arrow go through a wall? Three steps may clip one, because the page draws exactly these, and no others:
 *  1. The hop off a wall that the player stands on, to the nearest clear point beside it.
 *  2. The first step of a walk from the list. The list walks between whole metres and asks for walls there. Then it joins the real dot to it.
 *  3. The last step of such a walk, from a whole metre to the real place.
 *  The hop ends clear of every wall and the other two come once in an arrow, so nobody can cut through a wall with many small steps. */
export function throughWall(path: Point[], ground: Ground): boolean {
  const { walls, places } = ground
  return path.some((b, i) => {
    const a = path[i - 1]
    if (!a || !hitsWall(a, b, walls)) return false
    if (touchesWall(a, a, walls)) {
      const [near] = beside(a, ground, HOP)
      // Two faces can be equally near. The phones may pick the other one.
      if (near && apart(a, b) - apart(a, near) < 1e-6 && beside(a, ground, HOP).some((p) => apart(p, b) < 1e-6)) return false
    }
    const from = whole(a), to = whole(b)
    const first = i === 1 && same(b, to)
    const last = places.some(({ at }) => same(at, b)) && path.slice(1, i).every((p) => same(p, whole(p)))
    if (!first && !last) return true
    if (Math.abs(from.x - to.x) > 1 || Math.abs(from.y - to.y) > 1) return true
    return same(from, to) ? !last : hitsWall(from, to, walls)
  })
}
