import { bundled } from '../source/pin.ts'
import { seasonId } from '../source/index.ts'
import { dialRoom } from '../net/dial.ts'
import type { Dial } from './link.ts'

/** The live room holds only the made-up rounds, so a page that shows another season must not draw them on its own map. */
export const liveSeason = seasonId === bundled
export const dialLive: Dial = (roomId, heard) => {
  if (liveSeason) return dialRoom(roomId, heard)
  queueMicrotask(() => heard.mismatch(bundled))
  return { send: () => false, close() {} }
}
