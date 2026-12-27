import type { Card, HabitEarly, Role, View } from '@duck/contracts'
import { sameWords } from '@duck/contracts/words'
import type { Rounds } from './rounds.ts'
import { lastNew, roundOf, type RoomState } from './rules.ts'

function earlyOnly(habit: Rounds['habits'][number]): HabitEarly {
  const { later: _later, state: _state, boxes, ...rest } = habit
  return { ...rest, boxes: boxes.filter((b) => b.part === 'early') }
}
export const finalLine = (card: Card) =>
  card.leftOpen ? 'Still open: nobody has this job.' : `${card.who} checks it with ${card.withWhat}, ${card.when}. Skip it if ${card.skipIf}.`

/** The only code that decides what a screen may see. */
export function viewFor(role: Role, state: RoomState, rounds: Rounds): View {
  const { now, phase } = state
  const coach = role === 'coach'
  if (phase === 'lobby') {
    return {
      phase, habits: coach ? rounds.habits.map(earlyOnly) : null,
      seats: state.seats.map(({ seat, joined, code }) => ({ seat, joined, code: coach && !joined ? code : null })),
    }
  }
  if (phase === 'finished') return { phase, line: finalLine(state.card!), card: state.card!, mine: null }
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
  return {
    phase: 'drawing', round, mine: now.answers.find((a) => a.seat === role) ?? null,
    myReason: now.reasons.find((r) => r.seat === role)?.reason ?? null,
  }
}
