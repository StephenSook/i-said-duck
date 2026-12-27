// Finds a walk around the walls. Used once by scripts/routes.ts to store a route from every seat to every place.
import type { Point } from '@duck/contracts'

export type World = {
  madeUp: boolean
  name: string
  size: { w: number; h: number }
  walls: Point[][]
  places: { name: string; at: Point; level: number }[]
}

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

export const inWorld = (p: Point, world: World) => p.x >= 0 && p.y >= 0 && p.x <= world.size.w && p.y <= world.size.h

export function route(from: Point, to: Point, world: World): Point[] {
  const { w, h } = world.size
  const key = (x: number, y: number) => y * (w + 1) + x
  const start = { x: Math.round(from.x), y: Math.round(from.y) }
  const goal = { x: Math.round(to.x), y: Math.round(to.y) }
  const cost = new Map([[key(start.x, start.y), 0]])
  const back = new Map<number, Point>()
  const open = [start]
  const total = (p: Point) => cost.get(key(p.x, p.y))! + Math.hypot(goal.x - p.x, goal.y - p.y)
  while (open.length) {
    let best = 0
    open.forEach((p, i) => { if (total(p) < total(open[best]!)) best = i })
    const here = open.splice(best, 1)[0]!
    if (here.x === goal.x && here.y === goal.y) {
      const line = [to]
      for (let p = back.get(key(here.x, here.y)); p; p = back.get(key(p.x, p.y))) line.push(p)
      line[line.length - 1] = from
      return straighten(line.reverse(), world)
    }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const next = { x: here.x + dx, y: here.y + dy }
      if ((!dx && !dy) || next.x < 1 || next.y < 1 || next.x > w - 1 || next.y > h - 1 || hitsWall(here, next, world.walls)) continue
      const price = cost.get(key(here.x, here.y))! + Math.hypot(dx, dy)
      if (price >= (cost.get(key(next.x, next.y)) ?? Infinity)) continue
      cost.set(key(next.x, next.y), price)
      back.set(key(next.x, next.y), here)
      if (!open.some((p) => p.x === next.x && p.y === next.y)) open.push(next)
    }
  }
  return []
}

// Unlike stored paths, new bends must not even graze a corner or run along an edge.
export function touchesWall(a: Point, b: Point, walls: Point[][]): boolean {
  return walls.some(wall => insideWall(b, wall) || wall.some((c, i) => touchesEdge(a, b, c, wall[(i + 1) % wall.length]!)))
}

export function touchesEdge(a: Point, b: Point, c: Point, d: Point) {
  return Math.max(a.x, b.x) >= Math.min(c.x, d.x) && Math.min(a.x, b.x) <= Math.max(c.x, d.x)
    && Math.max(a.y, b.y) >= Math.min(c.y, d.y) && Math.min(a.y, b.y) <= Math.max(c.y, d.y)
    && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

export function straighten(line: Point[], world: World, blocked = hitsWall): Point[] {
  const out = [line[0]!]
  let at = 0
  while (at < line.length - 1) {
    let next = line.length - 1
    while (next > at + 1 && blocked(line[at]!, line[next]!, world.walls)) next--
    out.push(line[next]!)
    at = next
  }
  return out
}
