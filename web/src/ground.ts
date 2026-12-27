import { selected } from './source/index.ts'
import type { Place, PublicScene, Seat } from '@duck/contracts'
import places from '../../content/made-up/places.json' with { type: 'json' }
import map from '../../content/made-up/world.json' with { type: 'json' }
import { route, type World } from './map/route.ts'

export const world = selected?.content.world ?? map as unknown as World
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const walks = selected?.content.places ?? places as unknown as Record<string, Place[]>

const worked = new Map<string, Place[]>()
/** A live room has rounds of its own, so nobody stored their walks. The same search that made the stored ones finds them here. */
function walksIn({ id, players }: PublicScene): Place[] {
  const known = worked.get(id)
  if (known) return known
  const seated = players.filter((p) => p.seat !== null)
  const found = world.places.map((place) => ({
    ...place, routeFrom: Object.fromEntries(seated.map((p) => [p.seat, route({ x: p.x, y: p.y }, place.at, world)])) as Record<Seat, Place['routeFrom'][Seat]>,
  })).filter((place) => Object.values(place.routeFrom).every((path) => path.length > 1))
  worked.set(id, found)
  return found
}

/** The walks for this round, in the order of the alphabet so the list says nothing about the spot. Null when the round is on another map. */
export const placesFor = (scene: PublicScene): Place[] | null =>
  (walks[scene.id] ?? (scene.map === world.name ? walksIn(scene) : null))?.toSorted((a, b) => a.name.localeCompare(b.name)) ?? null
