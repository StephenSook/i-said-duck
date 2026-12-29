// The walls a page may draw on. The made-up maps are part of the build. Match maps come from the uploaded files, see match.ts.
import type { Point, PublicScene } from '@duck/contracts'
import maps from '../../content/made-up/maps.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }

export type Walls = Point[][]
export type Floor = { name: string; madeUp: boolean; walls: Walls }

const BUILT_IN: Floor[] = [world, ...maps.maps]
/** The same question the page asks before it draws a round on a map. */
export const wallsFor = (scene: PublicScene, floors = BUILT_IN): Walls[] =>
  floors.filter((f) => f.name === scene.map && f.madeUp === scene.madeUp).map((f) => f.walls)
