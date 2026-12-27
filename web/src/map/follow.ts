import type { Point } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { hitsWall, inWorld, straighten, touchesEdge, touchesWall, type World } from './route.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const MIN_STEP = 0.6
type Stroke = { path: Point[]; strokes: number[] }

// One metre cells. Fill each row between pairs of wall crossings. Check the links
// between centres only when visited, since a thin or diagonal wall can split them.
const maps = new WeakMap<World, (at: Point) => Point[]>()
function neighbours(world: World) {
  const known = maps.get(world)
  if (known) return known
  const { w, h } = world.size
  const solid = new Uint8Array(w * h)
  for (const wall of world.walls) for (let y = 0.5; y < h; y++) {
    const row: number[] = []
    wall.forEach((a, i) => {
      const b = wall[(i + 1) % wall.length]!
      if (a.y > y !== b.y > y) row.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y))
    })
    row.sort((a, b) => a - b)
    const base = Math.floor(y) * w
    for (let i = 1; i < row.length; i += 2) solid.fill(1, base + Math.round(row[i - 1]!), base + Math.round(row[i]!))
  }
  // A link spans at most 1.5 m on either axis. Index just the edges it could touch.
  const tile = (n: number) => Math.floor(n / 6)
  const cols = tile(w) + 1
  const edges: [Point, Point][][] = []
  for (const wall of world.walls) wall.forEach((a, i) => {
    const b = wall[(i + 1) % wall.length]!
    for (let x = Math.max(0, tile(Math.min(a.x, b.x) - 1.5)); x <= Math.min(cols - 1, tile(Math.max(a.x, b.x) + 1.5)); x++) {
      for (let y = Math.max(0, tile(Math.min(a.y, b.y) - 1.5)); y <= tile(Math.max(a.y, b.y) + 1.5); y++) {
        const bucket = edges[y * cols + x] ??= []
        bucket.push([a, b])
      }
    }
  })
  const cells: Point[] = []
  const links = new WeakMap<Point, Point[]>()
  const near = (at: Point) => {
    const cached = links.get(at)
    if (cached) return cached
    const local = edges[tile(at.y) * cols + tile(at.x)]
    const found: Point[] = []
    for (let x = Math.floor(at.x) - 1; x <= Math.floor(at.x) + 1; x++) {
      for (let y = Math.floor(at.y) - 1; y <= Math.floor(at.y) + 1; y++) {
        const id = y * w + x
        if (x < 0 || y < 0 || x >= w || y >= h || solid[id]) continue
        const next = cells[id] ??= { x: x + 0.5, y: y + 0.5 }
        if (next !== at && !local?.some(([a, b]) => touchesEdge(at, next, a, b))) found.push(next)
      }
    }
    links.set(at, found)
    return found
  }
  maps.set(world, near)
  return near
}

// Bounded A*. Join both exact endpoints by sight, never by rounding into a wall.
function detour(from: Point, to: Point, world: World, limit: number): Point[] {
  const near = neighbours(world)
  // For distant taps bias the queue toward the target, keeping the same length check.
  const bias = distance(from, to) > 20 ? 1.5 : 1
  const open = [{ at: from, cost: 0, total: distance(from, to) }]
  const best = new Map([[from, 0]])
  const back = new Map<Point, Point>()
  while (open.length) {
    let i = 0
    for (let j = 1; j < open.length; j++) if (open[j]!.total < open[i]!.total) i = j
    const { at, cost } = open.splice(i, 1)[0]!
    if (cost !== best.get(at)) continue
    if (at !== from && distance(at, to) <= 2 && !touchesWall(at, to, world.walls)) {
      const line = [to]
      for (let here: Point | undefined = at; here; here = back.get(here)) line.push(here)
      const walk = straighten(line.reverse(), world, touchesWall)
      if (walk.reduce((n, p, j) => j ? n + distance(p, walk[j - 1]!) : n, 0) <= limit) return walk.slice(1)
    }
    for (const next of near(at)) {
      const price = cost + distance(at, next)
      const left = distance(next, to)
      // Allow for the zigzag of the grid, then check the actual walk above.
      if (price + left > limit * 1.1 + 1 || price >= (best.get(next) ?? Infinity)) continue
      best.set(next, price)
      back.set(next, at)
      open.push({ at: next, cost: price, total: price + bias * left })
    }
  }
  return []
}

// Project onto nearby faces, just clear of the wall. Try the closest reachable one first.
function beside(p: Point, world: World, radius: number) {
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
      if (inWorld(q, world) && distance(q, p) <= radius && !touchesWall(q, q, world.walls)) options.push(q)
    }
  })
  return options.sort((a, b) => distance(a, p) - distance(b, p))
}

export function follow<T extends Stroke>(stroke: T, finger: Point, metresPerPixel: number, world: World, ms: number): T {
  const { path, strokes } = stroke
  const last = path.at(-1)
  if (!last || path.length >= constants.maxPoints || !inWorld(finger, world) || distance(last, finger) < MIN_STEP) return stroke
  // A player can stand right on a wall's face. Start just clear of it, or every way out would count as blocked.
  const here = touchesWall(last, last, world.walls) ? beside(last, world, 0.5)[0] ?? last : last
  let added = [finger]
  if (touchesWall(here, finger, world.walls)) {
    const radius = Math.min(5, 14 * metresPerPixel)
    const targets = touchesWall(finger, finger, world.walls) ? beside(finger, world, radius) : [finger]
    added = []
    for (const to of targets) {
      const step = distance(here, to)
      if (step < MIN_STEP) return stroke
      // On an ongoing drag a wobble can span an aisle. Allow at most one finger width more.
      const slack = path.length > 1 && to === finger ? Math.min(step, radius) : 0
      added = to !== finger && !touchesWall(here, to, world.walls) ? [to] : detour(here, to, world, 2 * step + 6 + slack)
      if (added.length) break
    }
  }
  if (!added.length) return stroke
  if (here !== last && hitsWall(last, added[0]!, world.walls)) added.unshift(here)
  const end = Math.max(ms, strokes.at(-1) ?? 0)
  const keep = added.slice(0, constants.maxPoints - path.length)
  return { ...stroke, path: [...path, ...keep], strokes: [...strokes, ...keep.map(() => end)] }
}
