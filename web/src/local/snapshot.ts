import type { Room } from './room.ts'

export const VERSION = 1

/** A room without the parts that ship with the page, and without any guess. */
export type PackedRoom = Omit<Room, 'content' | 'shown'> & { version: number; shown: Omit<Room['shown'][number], 'habit'>[] }

export function packRoom(room: Room): PackedRoom {
  const { content: _content, shown, now, ...rest } = room
  return { ...rest, version: VERSION, now: { ...now, guesses: [] }, shown: shown.map(({ habit: _habit, ...s }) => s) }
}
