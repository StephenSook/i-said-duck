import type { Point } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { inWorld, touchesWall, type World } from './route.ts'

export function stoppedShort(path: Point[], finger: Point, world: World): boolean {
  const end = path.at(-1)
  return !!end && path.length < constants.maxPoints && Math.hypot(end.x - finger.x, end.y - finger.y) > 3
    && inWorld(finger, world) && !touchesWall(finger, finger, world.walls)
}
