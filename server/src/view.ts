import type { HabitEarly, Role, View } from '@duck/contracts'
import { roomEnd } from '@duck/contracts/lines'
import { sameWords } from '@duck/contracts/words'
import type { Rounds } from './rounds.ts'
import { feelCounted, lastNew, roundOf, type RoomState } from './rules.ts'

function earlyOnly(habit: Rounds['habits'][number]): HabitEarly {
  const { later: _later, state: _state, boxes, ...rest } = habit
  return { ...rest, boxes: boxes.filter((b) => b.part === 'early') }
}

/** The only code that decides what a screen may see. */
export function viewFor(role: Role, { shown: kept, ...rest }: RoomState, rounds: Rounds): View {
  // The build before this one kept the choice beside each seat, and its rooms live for a day.
  const state = { ...rest, shown: kept.map(feelCounted) }
  const { now, phase } = state
  const coach = role === 'coach'
  if (phase === 'lobby') {
    return {
      phase, habits: coach ? rounds.habits.map(earlyOnly) : null,
      seats: state.seats.map(({ seat, joined, code }) => ({ seat, joined, code: coach && !joined ? code : null })),
    }
  }
  if (phase === 'finished') return { phase, line: roomEnd(state.card!, state.shown.at(-1)!), card: state.card!, mine: null }
  if (phase === 'revealed') {
    const shown = state.shown.at(-1)!
    const older = state.shown.slice(0, -1)
    const before = lastNew(older)
    // Only this room's own repeat of the words in `before`. Anything else would compare two different sentences.
    const control = before && shown.kind === 'new-words' ? older.findLast((s) => s.kind === 'same-words' && sameWords(s.wording, before.wording)) : null
    return { phase, now: shown, before, control: control ?? null }
  }
  if (phase === 'writing') {
    if (!coach) return { phase: 'waiting-for-coach' }
    return { phase, roundId: now.id, scene: now.record!.scene, notes: roundOf(state).notes, habit: earlyOnly(state.habit!), before: lastNew(state.shown) }
  }
  const round = roundOf(state)
  if (coach) {
    return {
      phase: 'coach-waiting', round, lockedCount: now.answers.length, reasonCount: now.reasons.length,
      revealFrom: new Date(now.revealFrom).toISOString(), goals: now.goals, habit: earlyOnly(state.habit!),
    }
  }
  const reason = now.reasons.find((r) => r.seat === role)?.reason ?? null
  return {
    phase: 'drawing', round, mine: now.answers.find((a) => a.seat === role) ?? null,
    myReason: reason && { word: reason.word, basis: reason.basis }, // sure or guessing stays in the room until the reveal, as in solo
  }
}
