// Puts numbered squares and place names on the map so that nothing covers anything else.
import type { Point } from '@duck/contracts'

export type Box2 = { x: number; y: number; w: number; h: number }   // x and y are the middle, all in metres
/** `more` = joined weapon squares: the real number is this or higher. */
export type Square = Box2 & { count: number; more: boolean }
type Size = { w: number; h: number }
type Ring = Point & { r: number }

export const SIDE = 26   // px
const TALL = 18          // px, a place name
const WIDE = 8.2         // px for each letter of a place name

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const middle = (points: Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / (points.length || 1), y: points.reduce((s, p) => s + p.y, 0) / (points.length || 1),
})
const touch = (a: Box2, b: Box2) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2
const into = (at: number, half: number, end: number) => Math.min(Math.max(at, half), end - half)

/** The nearest place to `at` where a box covers neither the ring, nor anything in `avoid`, and stays on the map. */
function free(at: Point, w: number, h: number, world: Size, avoid: Box2[], ring?: Ring): Point {
  const home = { x: into(at.x, w / 2, world.w), y: into(at.y, h / 2, world.h) }
  const ok = (p: Point) => {
    const box = { ...p, w, h }
    const gap = ring ? Math.hypot(Math.max(0, Math.abs(p.x - ring.x) - w / 2), Math.max(0, Math.abs(p.y - ring.y) - h / 2)) : Infinity
    return gap >= (ring?.r ?? 0) && !avoid.some((a) => touch(a, box))
  }
  if (ok(home)) return home
  // Look around in growing circles, so a number moves as little as it can.
  for (let away = h / 8; away < world.w; away += h / 8) for (let k = 0; k < 24; k++) {
    const p = { x: home.x + away * Math.cos((k * Math.PI) / 12), y: home.y + away * Math.sin((k * Math.PI) / 12) }
    if (p.x >= w / 2 && p.x <= world.w - w / 2 && p.y >= h / 2 && p.y <= world.h - h / 2 && ok(p)) return p
  }
  return home
}

/** Moves things of one size apart. The first one stays where it is. */
export function apart<T extends Point>(list: T[], { size, world, ring, avoid }: { size: number; world: Size; ring?: Ring; avoid: Box2[] }): T[] {
  const taken = [...avoid]
  return list.map((item) => {
    const at = free(item, size, size, world, taken, ring)
    taken.push({ ...at, w: size, h: size })
    return { ...item, ...at }
  })
}

/** `scale` is px for each metre. A square that would touch another joins it, and the numbers are added up.
 *  For weapons the bigger number stays, because a player can stand on two squares in one round. */
export function squares(cells: (Point & { count: number })[], { scale, world, merge, ring, avoid = [] }: { scale: number; world: Size; merge: 'sum' | 'max'; ring?: Ring; avoid?: Box2[] }): Square[] {
  const h = SIDE / scale
  const place = (x: number, y: number, count: number, more = false): Square => {
    const w = Math.max(SIDE, 12 + 9 * (count.toLocaleString('en-US').length + Number(more))) / scale
    return { ...free({ x, y }, w, h, world, avoid, ring), w, h, count, more }
  }
  let list = cells.map((c) => place(c.x, c.y, c.count))
  for (;;) {
    list.sort((a, b) => b.count - a.count || a.y - b.y || a.x - b.x)
    const out: Square[] = []
    for (const s of list) {
      const other = out.find((o) => touch(o, s))
      if (other) Object.assign(other, place(other.x, other.y, merge === 'sum' ? other.count + s.count : Math.max(other.count, s.count), merge === 'max'))
      else out.push({ ...s })
    }
    if (out.length === list.length) return out
    list = out
  }
}

/** Place names that fit. The ones nearest to `from` go first. With `aside`, the first one may move below or above `from`. */
export function clear(names: { name: string; at: Point }[], { scale, world, from, boxes, aside }: { scale: number; world: Size; from: Point; boxes: Box2[]; aside?: boolean }): (Box2 & { name: string })[] {
  const out: (Box2 & { name: string })[] = []
  for (const [i, { name, at }] of [...names].sort((a, b) => distance(a.at, from) - distance(b.at, from)).entries()) {
    const w = (name.length * WIDE + 8) / scale
    const h = TALL / scale
    const step = 31 / scale   // half of the footprints, half of a name, and a gap
    const spots = aside && !i ? [at, { x: from.x, y: from.y + step }, { x: from.x, y: from.y - step }] : [at]
    const box = spots.map(p => ({ name, x: into(p.x, w / 2, world.w), y: into(p.y, h / 2, world.h), w, h }))
      .find(b => ![...boxes, ...out].some((o) => touch(o, b)))
    if (box) out.push(box)
  }
  return out
}
