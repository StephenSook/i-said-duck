import { parseClientMsg, parseServerMsg } from '@duck/contracts/parse'
import type { Content } from '../content.ts'
import { apply, MAX_ROUNDS, SEATS, validReading, viewFor, type Room } from './room.ts'

const VERSION = 1

/** A room without the parts that ship with the page, and without any guess. */
export type PackedRoom = Omit<Room, 'content' | 'shown'> & { version: number; shown: Omit<Room['shown'][number], 'habit'>[] }

export function packRoom(room: Room): PackedRoom {
  const { content: _content, shown, now, ...rest } = room
  return { ...rest, version: VERSION, now: { ...now, guesses: [] }, shown: shown.map(({ habit: _habit, ...s }) => s) }
}

export function unpackRoom(room: PackedRoom, content: Content): Room {
  const { version, ...saved } = room
  const { now, phase, seats, shown } = saved
  if (version !== VERSION || !content.habits.some(h => h.id === room.habitId)) throw Error('Incompatible saved practice')
  const record = content.scenes.find(r => r.scene.id === now.sceneId)
  const revealed = phase === 'revealed' || phase === 'finished'
  const number = shown.length + (revealed ? 0 : 1)
  if (!record || record.habitId !== room.habitId || !['lobby', 'writing', 'drawing', 'revealed', 'finished'].includes(phase) ||
    !Array.isArray(shown) || number < 1 || number > MAX_ROUNDS || now.id !== `round-${number}` ||
    !Array.isArray(seats) || seats.length !== 5 || seats.some((s, i) => s.seat !== SEATS[i] || typeof s.joined !== 'boolean' || typeof s.code !== 'string') ||
    !Array.isArray(now.answers) || !Array.isArray(now.reasons) || !Array.isArray(now.guesses) || now.guesses.length ||
    !Array.isArray(now.goals) || ![now.sealedAt, now.revealFrom, room.revealAfter].every(Number.isFinite)) throw Error('Invalid saved round')
  const answered = new Set<number>()
  for (const { seat, roundId, ...draft } of now.answers) {
    if (!SEATS.includes(seat) || answered.has(seat) || roundId !== now.id || !draft.path.length) throw Error('Invalid saved answer')
    parseClientMsg({ type: 'lock', roundId, draft })
    answered.add(seat)
  }
  // Validate the original view against the live format before adding local choices.
  const restored: Room = { ...saved, content, shown: shown.map(({ coachReading, ...s }, i) => {
    const habit = content.habits.find(h => h.id === s.notes.habitId)
    if (!habit || habit.id !== room.habitId || s.id !== `round-${i + 1}` || !content.scenes.some(r => r.scene.id === s.scene.id && r.habitId === habit.id)) throw Error('Invalid saved scene')
    if (coachReading !== undefined && (room.recordings?.[s.id] || !validReading(s, coachReading))) throw Error('Invalid coach reading')
    const now = { ...s, habit }
    parseServerMsg({ type: 'view', view: { phase: 'revealed', now, before: null, control: null } })
    return now
  }) }
  parseServerMsg({ type: 'view', view: viewFor('coach', restored) })
  shown.forEach(({ coachReading }, i) => {
    if (coachReading) restored.shown[i]!.coachReading = coachReading
  })
  if (phase === 'finished' && saved.card) {
    const revealed = { ...restored, phase: 'revealed' as const, card: null }
    const finish = apply(revealed, 'coach', { ...saved.card, type: 'finish', roundId: now.id }, { now: now.sealedAt })
    if ('refused' in finish) return { ...revealed, redo: saved.card }
    return finish.room
  }
  return restored
}
