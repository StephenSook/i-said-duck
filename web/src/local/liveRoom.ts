import { bundled } from '../source/pin.ts'
import { sample } from '../content.ts'
import { selected } from '../source/index.ts'
import { borrowFloors, needsFloor, roomFloor, viewScenes } from './inLiveRoom.ts'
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

/** A seat of a match room asks for the room's floors at the first round it cannot draw. Until they are here, what the room says waits in order. */
function withFloors(roomId: string, heard: Heard) {
  let asked = false
  let waiting: Parameters<Heard['message']>[0][] | null = null
  let closed = false
  const pass: Heard['message'] = msg => {
    if (waiting) { waiting.push(msg); return }
    if (asked || msg.type !== 'view' || !needsFloor(viewScenes(msg.view))) return heard.message(msg)
    asked = true
    waiting = [msg]
    void borrowFloors('room', roomId, viewScenes(msg.view)).then(() => {
      const held = waiting ?? []
      waiting = null
      if (!closed) held.forEach(pass)
    })
  }
  // A new line starts with a view of its own, so what the old one said is not needed any more.
  const forget = () => { if (waiting) waiting = [] }
  return {
    heard: { ...heard, message: pass, open() { forget(); heard.open() }, lost(...why) { forget(); heard.lost(...why) } } satisfies Heard,
    close() { closed = true },
  }
}

export const dialLive: Dial = (roomId, heard) => {
  const floors = withFloors(roomId, nameLastRound(roomId, heard))
  const wire = dialRoom(roomId, floors.heard)
  return { ...wire, close() { floors.close(); wire.close() } }
}
