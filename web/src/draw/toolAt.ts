import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Notes, Place, Point } from '@duck/contracts'
import { inSpot, pointAlong } from '@duck/reader'
import { middle } from '../map/world.ts'

const { abilityReach, spotSlack } = constants
const STEPS = 20 // the slider moves in steps of 5%

/** Where a tool is used until the player moves it, as a share of the path. The name of a site is often a few metres past the marked spot,
 *  so the end can be out of reach. Then it is where the path comes closest. A path that never comes in reach keeps the end. */
export function toolAt(path: Point[], spot: Point[]): number {
  if (path.length < 2 || !spot.length || inSpot(path.at(-1)!, spot, abilityReach - spotSlack)) return 1
  const { x, y } = middle(spot)
  let best = 1
  let least = Infinity
  for (let i = STEPS; i >= 0; i--) {
    const p = pointAlong(path, i / STEPS)
    const far = Math.hypot(p.x - x, p.y - y)
    if (far < least) { least = far; best = i / STEPS }
  }
  return inSpot(pointAlong(path, best), spot, abilityReach) ? best : 1
}

/** The marked spot as one more place to choose. On a real map the name of a site is metres away from the device, and without this
 *  somebody who cannot draw has no way to go there. None when a named place is on the spot already. The walk is found when it is chosen. */
export function markedSpot(name: string, { spot, spotLevel: level }: Pick<Notes, 'spot' | 'spotLevel'>, places: Pick<Place, 'at' | 'level'>[]): (Omit<Place, 'routeFrom'> & { routeFrom?: undefined })[] {
  return !spot.length || places.some(p => p.level === level && inSpot(p.at, spot, 0)) ? [] : [{ name, at: middle(spot), level }]
}
