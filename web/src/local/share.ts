// Small, because the practice page needs it before anybody shares.
import { selected } from '../source/index.ts'
import type { Room } from './room.ts'

export const tooLong = 'This round needs more than 8,000 characters, so the link was not copied.'

export function shareable(room: Room) {
  const { content, shown } = room
  // A link is opened with the maps in our own files. A season from the server is not in them.
  return !selected && room.phase === 'finished' && !!room.card && !room.passing && !room.recordings &&
    room.seats.every(s => !s.joined && s.code === '') &&
    content.madeUp === true && content.world.madeUp === true && shown.length > 0 &&
    shown.every(s => s.scene.madeUp === true && content.scenes.some(r =>
      r.habitId === room.habitId && r.scene.id === s.scene.id && r.scene.madeUp === true))
}
