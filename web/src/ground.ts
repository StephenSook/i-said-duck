// What any screen may know before the reveal: the map, its walls and the stored walks.
// No habit is loaded here, so a player's page never holds a later count.
import type { Place, PublicScene } from '@duck/contracts'
import places from '../../content/made-up/places.json' with { type: 'json' }
import map from '../../content/made-up/world.json' with { type: 'json' }
import type { World } from './map/route.ts'

export const world = map as unknown as World
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const walks = places as unknown as Record<string, Place[]>

/** The stored walks for this round, in the order of the alphabet so the list says nothing about the spot. Null when we do not have the round. */
export const placesFor = (scene: PublicScene): Place[] | null =>
  walks[scene.id]?.toSorted((a, b) => a.name.localeCompare(b.name)) ?? null
