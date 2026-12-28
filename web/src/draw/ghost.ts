// The first-visit hint: where a ghost finger drags from the player's dot. It must never point at the spot.
import type { Point } from '@duck/contracts'
import { hitsWall, inWorld, type World } from '../map/route.ts'

/** The longest drag that has room wins. */
const LENGTHS = [11, 9, 8.5, 7, 5.5]
const TURNS = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16)
/** So the finger shows whole, away from the edge and away from the other players. */
const ROOM = 4.2
export const HAND_SCALE = 0.8

const middleOf = (points: Point[]) => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length })
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < ROOM
const nearEdge = (p: Point, { size }: World) => Math.min(p.x, p.y, size.w - p.x, size.h - p.y) < ROOM

/** A short straight drag, clear of walls, as far sideways from the spot as it can be. */
export function ghostEnd(start: Point, spot: Point[], world: World, others: Point[] = []): (Point & { angle: number }) | null {
  const middle = middleOf(spot)
  // Keep the entire drag outside a circle around the spot, even on unfamiliar maps.
  const radius = Math.max(...spot.map(p => Math.hypot(p.x - middle.x, p.y - middle.y)))
  const distance = Math.hypot(start.x - middle.x, start.y - middle.y)
  if (!spot.length || distance <= radius + 5) return null
  // Even on a narrow map each dot gets 14px type and a stroke.
  const room = 14 * 0.85 * world.size.w / 256 + 0.2 + 4 * HAND_SCALE
  const toSpot = Math.atan2(middle.y - start.y, middle.x - start.x)
  for (const length of LENGTHS) {
    const ends = TURNS
      .map((turn) => ({ x: start.x + Math.cos(turn) * length, y: start.y + Math.sin(turn) * length, towards: Math.cos(turn - toSpot) }))
      .filter((end) => end.towards <= 0.5 && distance - length * end.towards > radius + 5 &&
        inWorld(end, world) && !nearEdge(end, world) && !others.some((o) => near(o, end)) && !hitsWall(start, end, world.walls))
      .sort((a, b) => Math.abs(a.towards) - Math.abs(b.towards))
    // The fingertip is at the end. Leave room for the palm and a dot on either side.
    for (const { x, y } of ends) for (const [angle, dx, dy] of [[0, 1, 4], [-90, 4, -1], [90, -4, 1], [180, -1, -4]] as const) {
      const palm = (p: Point) => ({ x: p.x + dx * HAND_SCALE, y: p.y + dy * HAND_SCALE })
      const end = palm({ x, y })
      if (nearEdge(end, world) || nearEdge(palm(start), world)) continue
      if (others.every(p => Math.abs(p.x - end.x) > room || Math.abs(p.y - end.y) > room)) return { x, y, angle }
    }
  }
  return null
}
