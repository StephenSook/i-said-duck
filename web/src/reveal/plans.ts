import constants from '@duck/contracts/constants.json'
import type { Point, Seat, Shown } from '@duck/contracts'
import { pathLength } from '@duck/reader'
import type { World } from '../map/route.ts'

export type Plan = { place: string; seats: Seat[]; second: number }
// A line that stops this close, in metres, is at the place. A little further away is only near it.
const [AT, NEAR] = [4, 9]
const OPEN_GROUND = 'Open ground'
const gap = (p: World['places'][number], end: Point) => Math.hypot(p.at.x - end.x, p.at.y - end.y)

/** The name of the place where one line stops, as it would be if it were the only one. */
export function nameAt(end: Point, places: World['places']): string {
  const { name, far } = places.reduce((best, p) => { const far = gap(p, end); return far < best.far ? { name: p.name, far } : best }, { name: '', far: Infinity })
  return far < AT ? name : far < NEAR ? `Near ${name}` : OPEN_GROUND
}
/** One name for a whole group. Players who would get different names alone are near the place that is closest to all of them, never at it. */
function nameOf(ends: Point[], places: World['places']): string {
  const names = new Set(ends.map((end) => nameAt(end, places)))
  if (names.size === 1) return [...names][0]!
  const { name, far } = places.reduce((best, p) => { const far = Math.max(...ends.map((end) => gap(p, end))); return far < best.far ? { name: p.name, far } : best }, { name: '', far: Infinity })
  return far < NEAR ? `Near ${name}` : OPEN_GROUND
}

/** One row for each plan: who went, where it ends, and when the last of them gets there. The last point somebody drew counts, never the curve. */
export function plansOf(shown: Pick<Shown, 'answers' | 'reading'>, world: World): Plan[] {
  return shown.reading.groups.map((seats) => {
    const group = shown.answers.filter((a) => seats.includes(a.seat))
    return {
      seats,
      place: group.every((a) => a.hold) ? 'Stays put' : nameOf(group.map((a) => a.path.at(-1)!), world.places),
      second: Math.max(...group.map((a) => (a.hold ? 0 : a.leaveAt + pathLength(a.path) / constants.runSpeed))),
    }
  })
}
