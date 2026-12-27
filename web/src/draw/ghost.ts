// The first-visit hint: where a ghost finger drags from the player's dot. It must never point at the spot.
import type { Point } from '@duck/contracts'
import { hitsWall, inWorld, type World } from '../map/route.ts'

/** The longest drag that has room wins. */
const LENGTHS = [11, 9, 7, 5.5]
const TURNS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8)
/** So the finger shows whole, away from the edge and away from the other players. */
const ROOM = 4.2

const middleOf = (points: Point[]) => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length })
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < ROOM
const nearEdge = (p: Point, { size }: World) => Math.min(p.x, p.y, size.w - p.x, size.h - p.y) < ROOM

/** A short straight drag, clear of walls, as far sideways from the spot as it can be. */
export function ghostEnd(start: Point, spot: Point[], world: World, others: Point[] = []): Point | null {
  const middle = middleOf(spot)
  // Keep the entire drag outside a circle around the spot, even on unfamiliar maps.
  const radius = Math.max(...spot.map(p => Math.hypot(p.x - middle.x, p.y - middle.y)))
  const distance = Math.hypot(start.x - middle.x, start.y - middle.y)
  if (!spot.length || distance <= radius + 5) return null
  const toSpot = Math.atan2(middle.y - start.y, middle.x - start.x)
  for (const length of LENGTHS) {
    const ends = TURNS
      .map((turn) => ({ x: start.x + Math.cos(turn) * length, y: start.y + Math.sin(turn) * length, towards: Math.cos(turn - toSpot) }))
      .filter((end) => end.towards <= 0.5 && distance - length * end.towards > radius + 5 &&
        inWorld(end, world) && !nearEdge(end, world) && !others.some((o) => near(o, end)) && !hitsWall(start, end, world.walls))
      .sort((a, b) => Math.abs(a.towards) - Math.abs(b.towards))
    if (ends[0]) return { x: ends[0].x, y: ends[0].y }
  }
  return null
}
