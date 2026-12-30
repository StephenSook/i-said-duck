import type { Point } from '@duck/contracts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { inWorld, touchesWall } from '@duck/contracts/walls'
import { far, type World } from './world.ts'

export function stoppedShort(path: Point[], finger: Point, world: World): boolean {
  const end = path.at(-1)
  return !!end && path.length < constants.maxPoints && far(end, finger) > 3
    && inWorld(finger, world) && !touchesWall(finger, finger, world.walls)
}
