import { bundled } from '../source/pin.ts'
import { seasonId } from '../source/index.ts'
import { dialRoom } from '../net/dial.ts'
import { keep, kept } from './keep.ts'
import type { Dial } from './link.ts'

type Heard = Parameters<Dial>[1]
/**
 * The room's last view has the line, not the round it is about. A page that stayed on one connection from the reveal to the
 * finish knows which round that was, so it writes the id down. After a gap it does not know, and says nothing.
 * A finished room never opens again, so the id stays right after a reload.
 */
export function nameLastRound(roomId: string, heard: Heard): Heard {
  const slot = 'duck-last-' + roomId
  let round = ''
  return {
    ...heard,
    open() { round = ''; heard.open() },
    message(msg) {
      if (msg.type !== 'view') return heard.message(msg)
      const { view } = msg
      if (view.phase !== 'finished') round = view.phase === 'revealed' ? view.now.id : ''
      else if (round) keep(slot, round)
      const roundId = view.phase === 'finished' ? kept<string>(slot) : null
      heard.message(roundId ? { ...msg, view: { ...view, roundId } as typeof view } : msg)
    },
  }
}

/** The live room holds only the made-up rounds, so a page that shows another season must not draw them on its own map. */
export const liveSeason = seasonId === bundled
export const dialLive: Dial = (roomId, heard) => {
  if (liveSeason) return dialRoom(roomId, nameLastRound(roomId, heard))
  queueMicrotask(() => heard.mismatch(bundled))
  return { send: () => false, close() {} }
}
