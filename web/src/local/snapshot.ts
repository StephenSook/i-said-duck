import { feelCounted, withoutFeel } from './feel.ts'
import type { Room } from './room.ts'
import { newRoom, SEATS } from './setup.ts'

export const VERSION = 1

/** A room without the parts that ship with the page, and without any guess. */
export type PackedRoom = Omit<Room, 'content' | 'shown'> & { version: number; shown: Omit<Room['shown'][number], 'habit'>[] }

export function packRoom(room: Room): PackedRoom {
  const { content: _content, shown, now, ...rest } = room
  const revealed = room.phase === 'revealed' || room.phase === 'finished'
  const reasons = revealed ? withoutFeel(now.reasons) : now.reasons
  return { ...rest, version: VERSION, now: { ...now, reasons, guesses: [] },
    shown: shown.map(feelCounted).map(({ habit: _habit, ...s }) => s) }
}

export function checkRoom(room: PackedRoom, content: Room['content'], maxRounds: number) {
  const { version, ...saved } = room
  const { now, phase, seats, shown } = saved
  if (version !== VERSION || !content.habits.some(h => h.id === room.habitId)) throw Error('Incompatible saved practice')
  const record = content.scenes.find(r => r.scene.id === now.sceneId)
  const revealed = phase === 'revealed' || phase === 'finished'
  const number = shown.length + (revealed ? 0 : 1)
  if (!record || record.habitId !== room.habitId || !['lobby', 'writing', 'drawing', 'revealed', 'finished'].includes(phase) ||
    !Array.isArray(shown) || number < 1 || number > maxRounds || now.id !== `round-${number}` ||
    !Array.isArray(seats) || seats.length !== SEATS.length || seats.some((s, i) => s.seat !== SEATS[i] || typeof s.joined !== 'boolean' || typeof s.code !== 'string') ||
    !Array.isArray(now.answers) || !Array.isArray(now.reasons) || !Array.isArray(now.guesses) || now.guesses.length ||
    !Array.isArray(now.goals) || ![now.sealedAt, now.revealFrom, room.revealAfter].every(Number.isFinite)) throw Error('Invalid saved round')
  return saved
}

export const isOpening = (room: PackedRoom) => room.phase === 'writing' && room.shown?.length === 0

// No round has started. Rebuild from the current map, without loading the rules for answers.
export function restoreOpening(old: PackedRoom, content: Room['content']) {
  const { id, habitId, now, passing } = checkRoom(old, content, 1)
  if (now.answers.length || (passing !== undefined && typeof passing !== 'boolean')) throw Error('Invalid saved opening')
  return { ...newRoom(content, { id, habitId, sceneId: now.sceneId, revealAfter: 0 }), passing }
}
