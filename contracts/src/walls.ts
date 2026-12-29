// The one rule about arrows and walls. Solo and the room server both use it, so they always say the same.
import type { Point } from './types.ts'

export const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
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

/** The page lets a player who stands right on a wall leave it with one hop. The same number as in web/src/map/follow.ts. */
const HOP = 0.5
const whole = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) })

/** Does this arrow go through a wall? Two kinds of step may clip one, because the page itself draws them for people who stand at a wall:
 *  a hop of half a metre that ends in the open, and a step of the walk list. The list walks from one whole metre to the next, asks for walls
 *  there, and then joins the real dot and the real place to it. So such a step counts as free when it is free between the whole metres. */
export function throughWall(path: Point[], walls: Point[][]): boolean {
  return path.some((b, i) => {
    const a = path[i - 1]
    if (!a || !hitsWall(a, b, walls)) return false
    if (Math.hypot(b.x - a.x, b.y - a.y) <= HOP && !walls.some((w) => insideWall(b, w))) return false
    const from = whole(a), to = whole(b)
    const dx = Math.abs(from.x - to.x), dy = Math.abs(from.y - to.y)
    return dx > 1 || dy > 1 || (dx + dy > 0 && hitsWall(from, to, walls))
  })
}
