import type { Point, PublicScene } from '@duck/contracts'
import type { World } from './route.ts'

export type Spot = { name: string; at: Point }

const middle = (points: Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length,
})
/** The named place nearest to a point, worded so it fits inside a sentence. */
export function landmark(at: Point, places: Spot[]): string {
  const far = (p: Spot) => Math.hypot(p.at.x - at.x, p.at.y - at.y)
  return places.reduce((best, p) => (far(p) < far(best) ? p : best)).name.replace(/^The /, 'the ')
}
export const spotName = (spot: Point[], places: Spot[]) => landmark(middle(spot), places)

/** The frozen scene is public. This description never takes answers or a reading. */
export function describe(world: World, scene: PublicScene, spot: Point[]) {
  const starts = scene.players.map(p =>
    `${p.ours ? 'Seat ' + p.seat + ' starts' : 'Enemy'} near ${landmark(p, world.places)}.`)
  return `The spot is near ${spotName(spot, world.places)}. ${starts.join(' ')}`
}
