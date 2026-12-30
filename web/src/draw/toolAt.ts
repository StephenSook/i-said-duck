import constants from '@duck/contracts/constants.json' with { type: 'json' }
import type { Notes, Place, Point } from '@duck/contracts'
import { inSpot, metresToSpot, pointAlong } from '@duck/reader'
import { middle } from '../map/world.ts'

const { abilityReach, spotSlack } = constants

/** Where a tool is used until the player moves it, as a share of the path. The name of a site is often a few metres past the marked spot,
 *  so the end can be out of reach. Then it is where the path comes closest to the middle, or where it first comes in reach. A path that never does keeps the end. */
export function toolAt(path: Point[], spot: Point[]): number {
  if (path.length < 2 || !spot.length || inSpot(path.at(-1)!, spot, abilityReach - spotSlack)) return 1
  const m = middle(spot)
  let walked = 0
  let best = 0
  let least = Infinity
  path.forEach((b, i) => {
    const a = path[i - 1] ?? b
    const x = b.x - a.x, y = b.y - a.y
    const long = Math.hypot(x, y)
    // The point of this piece that is nearest to the middle of the spot.
    const t = long && Math.max(0, Math.min(1, ((m.x - a.x) * x + (m.y - a.y) * y) / long ** 2))
    const far = Math.hypot(a.x + t * x - m.x, a.y + t * y - m.y)
    if (far < least) { least = far; best = walked + t * long }
    walked += long
  })
  const share = walked && Math.min(1, best / walked)
  if (inSpot(pointAlong(path, share), spot, abilityReach)) return share
  // A spot is not always round, so a point further from the middle can still be in reach.
  // Stay a little inside, because the reader does not count the limit itself.
  const first = metresToSpot(path, spot, abilityReach - spotSlack) ?? metresToSpot(path, spot, abilityReach - 0.01)
  return first === null ? 1 : Math.min(1, first / walked)
}

/** The marked spot as one more place to choose. On a real map the name of a site is metres away from the device, and without this
 *  somebody who cannot draw has no way to go there. None when a named place is on the spot already. The walk is found when it is chosen. */
export function markedSpot(name: string, { spot, spotLevel: level }: Pick<Notes, 'spot' | 'spotLevel'>, places: Pick<Place, 'at' | 'level'>[]): (Omit<Place, 'routeFrom'> & { routeFrom?: undefined })[] {
  return !spot.length || places.some(p => p.level === level && inSpot(p.at, spot, 0)) ? [] : [{ name, at: middle(spot), level }]
}
