// The maps a page may draw on. The made-up maps are part of the build. Match maps come from the uploaded files, see match.ts.
import type { Draft, PublicScene } from '@duck/contracts'
import { throughWall, type Ground } from '@duck/contracts/walls'
import maps from '../../content/made-up/maps.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }

export type Floor = Ground & { name: string; madeUp: boolean }

const BUILT_IN: Floor[] = [world, ...maps.maps]
/** The same question the page asks before it draws a round on a map. */
const fits = (scene: PublicScene, floors: Floor[]) => floors.filter((f) => f.name === scene.map && f.madeUp === scene.madeUp)

/** `floors` are the maps of an upload. A made-up round can be on the map of the build or on one of an upload, so it is behind a wall only when
 *  each of them says so. With no map at all nothing is. */
export function behindWall(path: Draft['path'], scene: PublicScene, floors: Floor[] = []): boolean {
  const maps = [...fits(scene, BUILT_IN), ...fits(scene, floors)]
  return maps.length > 0 && maps.every((map) => throughWall(path, map))
}
