import type { Place, PublicScene, Seat } from '@duck/contracts'
import { madeUp, sample } from './content.ts'
import { route, type World } from './map/route.ts'

export const world = madeUp.world
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const worked = new WeakMap<PublicScene, Map<Seat | undefined, { world: World; places: Place[] }>>()

export function fitsMap(scene: PublicScene, world: World) {
  return scene.map === world.name && scene.madeUp === world.madeUp
}

/** A room supplies starts, not walks. Only reuse stored walks from those exact starts. A phone asks for its own seat alone. */
export function placesFor(scene: PublicScene, world = sample.world, seat?: Seat): Place[] | null {
  if (!fitsMap(scene, world)) return null
  const stored = world === sample.world ? sample.places : world === madeUp.world ? madeUp.places : undefined
  const seated = scene.players.filter(p => p.seat !== null)
  const walks = stored && Object.hasOwn(stored, scene.id) && stored[scene.id]
  const seats = worked.get(scene) ?? new Map<Seat | undefined, { world: World; places: Place[] }>()
  worked.set(scene, seats)
  let known = seats.get(seat)
  if (known?.world !== world) {
    const sameStarts = walks && walks.every(place => seated.every(p => {
      const start = place.routeFrom[p.seat!][0]
      return start?.x === p.x && start.y === p.y
    }))
    const asked = seated.filter(p => !seat || p.seat === seat)
    const found = sameStarts ? walks : world.places.map(place => ({
      ...place, routeFrom: Object.fromEntries(asked.map(p => [p.seat, route({ x: p.x, y: p.y }, place.at, world)])) as Place['routeFrom'],
    }))
    known = { world, places: found
      .filter(({ routeFrom }) => seat ? routeFrom[seat]?.length > 1 : Object.values(routeFrom).every(path => path.length > 1))
      .toSorted((a, b) => a.name.localeCompare(b.name)) }
    seats.set(seat, known)
  }
  return known.places
}
