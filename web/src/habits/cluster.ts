// Puts numbered squares and place names on the map so that nothing covers anything else.
import type { Point } from '@duck/contracts'

export type Box2 = { x: number; y: number; w: number; h: number }   // x and y are the middle, all in metres
export type Square = Box2 & { count: number }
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

/** `scale` is px for each metre. A square that would touch another joins it, and the numbers are added up.
 *  For weapons the bigger number stays, because a player can stand on two squares in one round. */
export function squares(cells: (Point & { count: number })[], { scale, world, merge, ring }: { scale: number; world: Size; merge: 'sum' | 'max'; ring?: Ring }): Square[] {
  const h = SIDE / scale
  const place = (x: number, y: number, count: number): Square => {
    const w = Math.max(SIDE, 12 + 9 * count.toLocaleString('en-US').length) / scale
    const at = { x: into(x, w / 2, world.w), y: into(y, h / 2, world.h) }
    if (ring) {
      const need = ring.r + w / 2
      const from = Math.atan2(at.y - ring.y, at.x - ring.x)
      for (let k = 0; k < 24 && distance(at, ring) < need - 1e-9; k++) {
        const turn = from + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 12)
        const to = { x: ring.x + need * Math.cos(turn), y: ring.y + need * Math.sin(turn) }
        if (to.x >= w / 2 && to.x <= world.w - w / 2 && to.y >= h / 2 && to.y <= world.h - h / 2) Object.assign(at, to)
      }
    }
    return { ...at, w, h, count }
  }
  let list = cells.map((c) => place(c.x, c.y, c.count))
  for (;;) {
    list.sort((a, b) => b.count - a.count || a.y - b.y || a.x - b.x)
    const out: Square[] = []
    for (const s of list) {
      const other = out.find((o) => touch(o, s))
      if (other) Object.assign(other, place(other.x, other.y, merge === 'sum' ? other.count + s.count : Math.max(other.count, s.count)))
      else out.push({ ...s })
    }
    if (out.length === list.length) return out
    list = out
  }
}

/** Place names that fit. The ones nearest to `from` go first. */
export function clear(names: { name: string; at: Point }[], { scale, world, from, boxes }: { scale: number; world: Size; from: Point; boxes: Box2[] }): (Box2 & { name: string })[] {
  const out: (Box2 & { name: string })[] = []
  for (const { name, at } of [...names].sort((a, b) => distance(a.at, from) - distance(b.at, from))) {
    const w = (name.length * WIDE + 8) / scale
    const h = TALL / scale
    const box = { name, x: into(at.x, w / 2, world.w), y: into(at.y, h / 2, world.h), w, h }
    if (![...boxes, ...out].some((o) => touch(o, box))) out.push(box)
  }
  return out
}
