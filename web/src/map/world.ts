import type { Point } from '@duck/contracts'
import { hitsWall } from '@duck/contracts/walls'

export type World = {
  madeUp: boolean
  name: string
  size: { w: number; h: number }
  walls: Point[][]
  places: { name: string; at: Point; level: number }[]
}

export const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export const middle = (points: Point[]) => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
})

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
