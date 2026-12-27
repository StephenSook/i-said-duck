import constants from '@duck/contracts/constants.json'
import type { Seat, Shown } from '@duck/contracts'
import { pathLength } from '@duck/reader'
import type { World } from '../map/route.ts'

export type Plan = { place: string; seats: Seat[]; second: number }
// A line that stops this close, in metres, is at the place. A little further away is only near it.
const [AT, NEAR] = [4, 9]

/** One row for each plan: who went, where it ends, and when the last of them gets there. The last point somebody drew counts, never the curve. */
export function plansOf(shown: Pick<Shown, 'answers' | 'reading'>, world: World): Plan[] {
  return shown.reading.groups.map((seats) => {
    const group = shown.answers.filter((a) => seats.includes(a.seat))
    const ends = group.map((a) => a.path.at(-1)!)
    const middle = { x: ends.reduce((s, p) => s + p.x, 0) / ends.length, y: ends.reduce((s, p) => s + p.y, 0) / ends.length }
    const far = (p: World['places'][number]) => Math.hypot(p.at.x - middle.x, p.at.y - middle.y)
    const place = world.places.length ? world.places.reduce((best, p) => (far(p) < far(best) ? p : best)) : null
    return {
      seats,
      place: group.every((a) => a.hold) ? 'Stays put' : !place || far(place) >= NEAR ? 'Open ground' : far(place) < AT ? place.name : `Near ${place.name}`,
      second: Math.max(...group.map((a) => (a.hold ? 0 : a.leaveAt + pathLength(a.path) / constants.runSpeed))),
    }
  })
}
