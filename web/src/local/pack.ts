import type { Content } from '../content.ts'
import type { Room } from './room.ts'

/** A room without the parts that ship with the page, and without any guess. */
export type PackedRoom = Omit<Room, 'content' | 'shown'> & { shown: Omit<Room['shown'][number], 'habit'>[] }

export function packRoom(room: Room): PackedRoom {
  const { content: _content, shown, now, ...rest } = room
  return { ...rest, now: { ...now, guesses: [] }, shown: shown.map(({ habit: _habit, ...s }) => s) }
}
export const unpackRoom = (room: PackedRoom, content: Content): Room => ({
  ...room, content, shown: room.shown.map((s) => ({ ...s, habit: content.habits.find((h) => h.id === s.notes.habitId)! })),
})
