import type { Place, PublicScene, Seat } from '@duck/contracts'
import { madeUp, sample, type Content } from './content.ts'
import { route } from './map/route.ts'

export const world = madeUp.world
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const worked = new WeakMap<PublicScene, Place[]>()

export function fitsMap(scene: PublicScene, content: Content) {
  return scene.map === content.world.name && scene.madeUp === content.madeUp
}

/** A room supplies starts, not walks. Only reuse stored walks from those exact starts. */
export function placesFor(scene: PublicScene, content = sample): Place[] | null {
  if (!fitsMap(scene, content)) return null
  const { world, places } = content
  const seated = scene.players.filter(p => p.seat !== null)
  const walks = Object.hasOwn(places, scene.id) && places[scene.id]
  const sorted = (list: Place[]) => list.toSorted((a, b) => a.name.localeCompare(b.name))
  if (walks && walks.every(place => seated.every(p => {
    const start = place.routeFrom[p.seat!]![0]
    return start?.x === p.x && start.y === p.y
  }))) return sorted(walks)
  if (content !== sample) return null
  const cached = worked.get(scene)
  if (cached) return cached
  const found = world.places.map(place => ({
    ...place, routeFrom: Object.fromEntries(seated.map(p => [p.seat, route({ x: p.x, y: p.y }, place.at, world)])) as Record<Seat, Place['routeFrom'][Seat]>,
  })).filter(place => Object.values(place.routeFrom).every(path => path.length > 1))
  const result = sorted(found)
  worked.set(scene, result)
  return result
}
