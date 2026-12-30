// Starting a practice needs the coach's notes before it needs the rules for an arrow.
import type { Habit, HabitEarly, Notes, Round, Seat, Shown, View } from '@duck/contracts'
import type { Content } from '../content.ts'
import { ourTurret } from '../us.ts'
import { mixedPatches, share } from '../ui/words.ts'
import type { Room } from './room.ts'

export const SEATS: Seat[] = [1, 2, 3, 4, 5]
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
export const REVEAL_AFTER = 30_000

export const fresh = (n: number, sceneId: string): Room['now'] => ({
  id: `round-${n}`, sceneId, kind: 'first', wording: '', goals: [], sealHash: '', salt: '', sealedAt: 0, revealFrom: 0, answers: [], reasons: [], guesses: [],
})

/** With codes the room opens in its lobby. Without them it opens on the coach's page, for one person alone. */
export function newRoom(content: Content, options: { id?: string; habitId?: string; sceneId?: string; codes?: string[]; revealAfter?: number } = {}): Room {
  const { id = crypto.randomUUID(), habitId, sceneId, codes, revealAfter = REVEAL_AFTER } = options
  const record = content.scenes.find((s) => (sceneId ? s.scene.id === sceneId : s.habitId === habitId)) ?? content.scenes[0]!
  return {
    id, content, habitId: record.habitId, phase: codes ? 'lobby' : 'writing', now: fresh(1, record.scene.id), shown: [], card: null, revealAfter,
    seats: SEATS.map((seat, i) => ({ seat, joined: false, code: codes?.[i] ?? '' })),
  }
}

export const recordOf = (room: Room) => room.content.scenes.find((s) => s.scene.id === room.now.sceneId)!
export const habitOf = (room: Room): Habit => room.content.habits.find((h) => h.id === room.habitId)!

// Which round is this one compared with? Always the latest round that brought its own words.
export const baseline = (shown: Shown[]): Shown | null => shown.findLast((s) => s.kind !== 'same-words') ?? null

export function earlyOnly(habit: Habit): HabitEarly {
  const { later: _later, state: _state, ...rest } = habit
  return { ...rest, boxes: rest.boxes.filter((b) => b.part === 'early') }
}

export function roundOf(room: Room): Round {
  const { now } = room
  const { team, ability, early, boxes } = habitOf(room)
  const { scene, spot, spotLevel, roundEndsAt } = recordOf(room)
  const text = `${room.habitId === ourTurret ? 'We' : team} set the ${ability.toLowerCase()} here in ${share(early)}, ${early.from ? early.from + ' to ' + early.to : 'dates unavailable'}${mixedPatches(boxes, 'early')}.`
  const notes: Notes = { habitId: room.habitId, text, early, spot, spotLevel }
  return { id: now.id, scene, roundEndsAt, notes, wording: now.wording, sealHash: now.sealHash, sealedAt: new Date(now.sealedAt).toISOString() }
}

export function writingView(room: Room): Extract<View, { phase: 'writing' }> {
  return { phase: 'writing', roundId: room.now.id, scene: recordOf(room).scene, notes: roundOf(room).notes, habit: earlyOnly(habitOf(room)), before: baseline(room.shown) }
}
