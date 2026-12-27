import type { Habit } from '@duck/contracts'
import { strongest } from './count.ts'
import type { HabitData } from './join.ts'
import { EARLY_MATCHES, EARLY_ROUNDS, LATER_ROUNDS } from './rule.ts'
import { action, rate, span } from './say.ts'

// The Teapots stand for us in the made-up season. Their turret also appears in the later match.
export const OUR_TEAM = 'Teapots'

export function smallSample(h: Habit) {
  return h.early.rounds < EARLY_ROUNDS || h.early.series < EARLY_MATCHES || h.later.rounds < LATER_ROUNDS
}

export function ourHabits(data: HabitData) {
  const ours = data.habits.filter(h => data.madeUp && h.team === OUR_TEAM)
  const enough = ours.filter(h => !smallSample(h))
  return strongest(enough.length ? enough : ours).slice(0, 4)
}

export function ourLine(h: Habit, data: HabitData, first: boolean) {
  const now = { alive: 'we still do', dead: 'we rarely do now', unclear: 'it is unclear if we still do' }[h.state]
  const lead = first ? 'We were easiest to read when we' : 'We'
  return `${lead} ${action(h, data)} in ${rate(h.early)} (${span(h.early)}) and ${now} (${rate(h.later)}, ${span(h.later)}).`
}
