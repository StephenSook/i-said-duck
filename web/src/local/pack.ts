import type { Draft } from '@duck/contracts'
import { parseClientMsg, parseDraft, parseServerMsg } from '@duck/contracts/parse'
import type { Content } from '../content.ts'
import { apply, MAX_ROUNDS, SEATS, validReading, viewFor, type Room } from './room.ts'
import { feelCounted } from './feel.ts'
import { checkRoom, type PackedRoom } from './snapshot.ts'
export { packRoom, type PackedRoom } from './snapshot.ts'

export function restore(old: PackedRoom, content: Content, draft?: Draft | null) {
  const room = unpackRoom(old, content)
  const mine = draft && parseDraft(draft, 'mine')
  if (mine && !mine.path.length) throw Error('Missing path')
  return { room, mine }
}

export function unpackRoom(room: PackedRoom, content: Content): Room {
  const saved = checkRoom(room, content, MAX_ROUNDS)
  const { now, phase, shown } = saved
  const answered = new Set<number>()
  for (const { seat, roundId, ...draft } of now.answers) {
    if (!SEATS.includes(seat) || answered.has(seat) || roundId !== now.id || !draft.path.length) throw Error('Invalid saved answer')
    parseClientMsg({ type: 'lock', roundId, draft })
    answered.add(seat)
  }
  // Before reveal the coach view contains only a count, so parse each saved reason here.
  for (const { seat, reason } of now.reasons) {
    if (!answered.has(seat)) throw Error('Reason without a saved answer')
    parseClientMsg({ type: 'reason', roundId: now.id, reason })
  }
  if (saved.recordings) saved.recordings = Object.fromEntries(Object.entries(saved.recordings).map(([id, recording]) => {
    const rounds = recording.rounds?.map(part => {
      parseServerMsg({ type: 'view', view: { phase: 'revealed', now: part.shown, before: null, control: null } })
      return { ...part, shown: feelCounted(part.shown) }
    })
    return [id, rounds ? { ...recording, rounds } : recording]
  }))
  // Validate the original view against the live format before adding local choices.
  const restored: Room = { ...saved, content, shown: shown.map(({ coachReading, ...s }, i) => {
    const habit = content.habits.find(h => h.id === s.notes.habitId)
    if (!habit || habit.id !== room.habitId || s.id !== `round-${i + 1}` || !content.scenes.some(r => r.scene.id === s.scene.id && r.habitId === habit.id)) throw Error('Invalid saved scene')
    if (coachReading !== undefined && (room.recordings?.[s.id] || !validReading(s, coachReading))) throw Error('Invalid coach reading')
    const now = { ...s, habit }
    parseServerMsg({ type: 'view', view: { phase: 'revealed', now, before: null, control: null } })
    return feelCounted(now)
  }) }
  if (phase === 'revealed' || phase === 'finished') restored.now = { ...now, reasons: restored.shown.at(-1)!.reasons }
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
