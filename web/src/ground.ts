import type { Place, PublicScene, Seat } from '@duck/contracts'
import { madeUp, sample } from './content.ts'
import { route, type World } from './map/route.ts'

export const world = madeUp.world
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const worked = new WeakMap<PublicScene, { world: World; places: Place[] }>()

export function fitsMap(scene: PublicScene, world: World) {
  return scene.map === world.name && scene.madeUp === world.madeUp
}

/** A room supplies starts, not walks. Only reuse stored walks from those exact starts. */
export function placesFor(scene: PublicScene, world = sample.world, seat?: Seat): Place[] | null {
  if (!fitsMap(scene, world)) return null
  const places = world === sample.world ? sample.places : world === madeUp.world ? madeUp.places : undefined
  const seated = scene.players.filter(p => p.seat !== null)
  const walks = places && Object.hasOwn(places, scene.id) && places[scene.id]
  let cached = worked.get(scene)
  if (cached?.world !== world) {
    const sameStarts = walks && walks.every(place => seated.every(p => {
      const start = place.routeFrom[p.seat!][0]
      return start?.x === p.x && start.y === p.y
    }))
    const found = sameStarts ? walks : world.places.map(place => ({
      ...place, routeFrom: Object.fromEntries(seated.map(p => [p.seat, route({ x: p.x, y: p.y }, place.at, world)])) as Place['routeFrom'],
    }))
    cached = { world, places: found.toSorted((a, b) => a.name.localeCompare(b.name)) }
    worked.set(scene, cached)
  }
  return cached.places.filter(({ routeFrom }) => seat ? routeFrom[seat].length > 1 : Object.values(routeFrom).every(path => path.length > 1))
}
