import type { Point, PublicScene } from '@duck/contracts'
import { landmark, spotName } from '../local/lines.ts'
import type { World } from './route.ts'

/** The frozen scene is public. This description never takes answers or a reading. */
export function describe(world: World, scene: PublicScene, spot: Point[]) {
  const starts = scene.players.map(p =>
    `${p.ours ? 'Seat ' + p.seat + ' starts' : 'Enemy'} near ${landmark(p, world.places)}.`)
  return `The spot is near ${spotName(spot, world.places)}. ${starts.join(' ')}`
}
