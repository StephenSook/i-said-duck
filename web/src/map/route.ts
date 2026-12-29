// Finds a walk around the walls. scripts/routes.ts stores them for the packed rounds. A live room works them out on the phone.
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

type Step = { x: number; y: number; at: number; total: number; turn: number }
const before = (a: Step, b: Step) => a.total < b.total || (a.total === b.total && a.turn < b.turn)

function push(heap: Step[], step: Step) {
  let i = heap.push(step) - 1
  while (i) {
    const up = (i - 1) >> 1
    if (!before(step, heap[up]!)) break
    heap[i] = heap[up]!
    i = up
  }
  heap[i] = step
}

function pop(heap: Step[]): Step {
  const top = heap[0]!
  const last = heap.pop()!
  if (!heap.length) return top
  let i = 0
  for (;;) {
    let down = 2 * i + 1
    if (down + 1 < heap.length && before(heap[down + 1]!, heap[down]!)) down++
    if (down >= heap.length || !before(heap[down]!, last)) break
    heap[i] = heap[down]!
    i = down
  }
  heap[i] = last
  return top
}

// One byte for each step from one metre to the next: 0 not asked yet, 1 free, 2 a wall. Every walk on a map shares it.
const steps = new WeakMap<World, Uint8Array>()

/** The shortest walk on a grid of one metre. Of two equal steps, the one found first goes first, so a walk never changes. */
export function route(from: Point, to: Point, world: World): Point[] {
  const { w, h } = world.size
  const wide = Math.ceil(w) + 1
  let known = steps.get(world)
  if (!known) steps.set(world, known = new Uint8Array(wide * (Math.ceil(h) + 1) * 9))
  const start = { x: Math.round(from.x), y: Math.round(from.y) }
  const goal = { x: Math.round(to.x), y: Math.round(to.y) }
  const left = (x: number, y: number) => Math.hypot(goal.x - x, goal.y - y)
  const at = start.y * wide + start.x
  const cost = new Map([[at, 0]])
  const back = new Map<number, Step>()
  const waiting = new Map([[at, 0]])
  const heap: Step[] = [{ ...start, at, total: left(start.x, start.y), turn: 0 }]
  let turns = 1
  while (heap.length) {
    const here = pop(heap)
    if (waiting.get(here.at) !== here.turn) continue // a cheaper copy of this step went first
    waiting.delete(here.at)
    if (here.x === goal.x && here.y === goal.y) {
      const line = [to]
      for (let p = back.get(here.at); p; p = back.get(p.at)) line.push({ x: p.x, y: p.y })
      line[line.length - 1] = from
      return straighten(line.reverse(), world)
    }
    const paid = cost.get(here.at)!
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const x = here.x + dx, y = here.y + dy
      if ((!dx && !dy) || x < 1 || y < 1 || x > w - 1 || y > h - 1) continue
      const step = here.at * 9 + (dx + 1) * 3 + dy + 1
      let wall = known[step]
      if (!wall) known[step] = wall = hitsWall(here, { x, y }, world.walls) ? 2 : 1
      if (wall === 2) continue
      const price = paid + Math.hypot(dx, dy)
      const next = y * wide + x
      if (price >= (cost.get(next) ?? Infinity)) continue
      cost.set(next, price)
      back.set(next, here)
      const turn = waiting.get(next) ?? turns++
      waiting.set(next, turn)
      push(heap, { x, y, at: next, total: price + left(x, y), turn })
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
