import type { Point, PublicScene } from '@duck/contracts'
import type { World } from './route.ts'

export type Spot = { name: string; at: Point }

const AT = 4
export const NEAR = 9
export const OPEN_GROUND = 'Open ground'
export const gap = (p: Spot, end: Point) => Math.hypot(p.at.x - end.x, p.at.y - end.y)
const closest = (at: Point, places: Spot[]) => places.reduce((best, p) => gap(p, at) < gap(best, at) ? p : best)

/** Use the same distances in metres for the reveal and each player's card. */
export function nameAt(end: Point, places: Spot[]): string {
  if (!places.length) return OPEN_GROUND
  const place = closest(end, places)
  const far = gap(place, end)
  return far < AT ? place.name : far < NEAR ? `Near ${place.name}` : OPEN_GROUND
}

const middle = (points: Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length,
})
/** The named place nearest to a point, worded so it fits inside a sentence. */
export function landmark(at: Point, places: Spot[]): string {
  return closest(at, places).name.replace(/^The /, 'the ')
}
export const spotName = (spot: Point[], places: Spot[]) => landmark(middle(spot), places)

/** The frozen scene is public. This description never takes answers or a reading. */
export function describe(world: World, scene: PublicScene, spot: Point[]) {
  const starts = scene.players.map(p =>
    `${p.ours ? 'Seat ' + p.seat + ' starts' : 'Enemy'} near ${landmark(p, world.places)}.`)
  return `The spot is near ${spotName(spot, world.places)}. ${starts.join(' ')}`
}
