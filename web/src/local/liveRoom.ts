import { bundled } from '../source/pin.ts'
import { sample } from '../content.ts'
import { selected } from '../source/index.ts'
import { roomFloor, viewScenes } from './inLiveRoom.ts'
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
  // A season can be switched off even when its test rooms are made up.
  let clearOnClose = !!selected
  return {
    ...heard,
    lost(why) { heard.lost(why, clearOnClose && why === 'no-room') },
    open() { round = ''; heard.open() },
    message(msg) {
      if (msg.type !== 'view') return heard.message(msg)
      const { view } = msg
      for (const scene of viewScenes(view)) {
        const floor = roomFloor(scene)
        if (!floor) return heard.mismatch(bundled)
        if (floor !== sample.world) clearOnClose = true
      }
      if (view.phase !== 'finished') round = view.phase === 'revealed' ? view.now.id : ''
      else if (round) keep(slot, round)
      const roundId = view.phase === 'finished' ? kept<string>(slot) : null
      heard.message(roundId ? { ...msg, view: { ...view, roundId } as typeof view } : msg)
    },
  }
}

export const dialLive: Dial = (roomId, heard) => {
  return dialRoom(roomId, nameLastRound(roomId, heard))
}
