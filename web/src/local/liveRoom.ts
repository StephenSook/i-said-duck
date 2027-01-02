import { clearRoom, mayShow, watchMatchEnd } from '../source/matchEnd.ts'
import { bundled } from '../source/pin.ts'
import { sample } from '../content.ts'
import { selected } from '../source/index.ts'
import { borrowFloors, giveBackFloors, needsFloors } from './borrow.ts'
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

/** A page in a match room asks for that room's floors before it shows the first round. Until they are here, what the room says waits in order. */
function withFloors(roomId: string, listener: Heard, hangUp: () => void) {
  const heard = nameLastRound(roomId, listener)
  let waiting: Parameters<Heard['message']>[0][] | null = null
  let closed = false
  let stop: (() => void) | undefined
  function close() {
    if (closed) return
    closed = true
    waiting = null
    stop?.()
    giveBackFloors('room', roomId)
    hangUp()
  }
  // A match room can close early too. Then the page says that, and only after the end that the rounds are over.
  function end() {
    close()
    clearRoom(roomId)
    listener.lost('no-room', true, !mayShow(false, Date.now()))
  }
  function active() {
    if (!closed && stop && !mayShow(false, Date.now())) end()
    return !closed
  }
  const message: Heard['message'] = msg => {
    if (!active()) return
    if (waiting) { waiting.push(msg); return }
    if (msg.type !== 'view') return heard.message(msg)
    const scenes = viewScenes(msg.view)
    const borrow = needsFloors('room', roomId, scenes, msg.view.phase === 'finished')
    if (!stop && (borrow || scenes.some(s => !s.madeUp))) {
      stop = watchMatchEnd(end)
      if (closed) return
    }
    if (!borrow) return heard.message(msg)
    waiting = [msg]
    // A short gap in the line must not cost the round. If they still did not come, the page goes on with what it has, and the next view asks again.
    void borrowFloors('room', roomId).then(async () => {
      for (const ms of [1000, 3000]) {
        if (closed || !needsFloors('room', roomId, scenes, msg.view.phase === 'finished')) break
        await new Promise(done => setTimeout(done, ms))
        if (!closed) await borrowFloors('room', roomId)
      }
      if (!active()) return
      const held = waiting ?? []
      waiting = null
      for (const old of held) heard.message(old)
    })
  }
  // The next connection starts with its own view.
  const forget = () => { if (waiting) waiting = [] }
  const events: Heard = {
    ...heard, message,
    open() { if (active()) { forget(); heard.open() } },
    lost(why) {
      if (closed) return
      if (why === 'no-room' && (stop || kept('duck-floors-room' + roomId))) return end()
      forget()
      heard.lost(why)
    },
  }
  return { heard: events, close }
}

export const dialLive: Dial = (roomId, listener) => {
  const floors = withFloors(roomId, listener, () => wire.close())
  const wire = dialRoom(roomId, floors.heard)
  return { ...wire, close: floors.close }
}
