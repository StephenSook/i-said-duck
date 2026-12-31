import type { Habit } from '@duck/contracts'
import { smallSample, strongest } from './count.ts'
import type { HabitData } from './join.ts'
import { action, lastSeen, rate, span } from './say.ts'

export { smallSample }

export function ourHabits(data: HabitData, team = data.ownTeam) {
  const ours = data.habits.filter(h => h.team === team)
  if (team === data.ownTeam && data.ownHabits) {
    const named = data.ownHabits.map(id => ours.find(h => h.id === id))
    if (named.every(h => h !== undefined)) return named
  }
  const enough = ours.filter(h => !smallSample(h))
  const ranked = strongest(enough.length ? enough : ours)
  return ranked.sort((a, b) => Number(b.state === 'alive') - Number(a.state === 'alive')).slice(0, 4)
}

/** The answer first, in one short sentence. The dates stand in the line under it. */
export function ourLine(h: Habit, data: HabitData) {
  const lead = h.state === 'dead' && strongest(data.habits.filter(x => x.team === h.team && !smallSample(x)))[0] === h
      ? 'Strongest early habit: we' : 'We'
  return `${lead} ${action(h, data)} in ${rate(h.early)}.`
}

export function ourNow(h: Habit) {
  if (!h.boxes.length || !h.later.from) {
    const other = h.state === 'alive' && h.roster === 'changed' ? 'Our name or our five changed. ' : ''
    return `${other}Later matches, ${rate(h.later)}. ${span(h.later)}`
  }
  if (!h.later.hits) return `Not seen in later matches: ${rate(h.later)}, ${span(h.later)}.`
  const now = { alive: h.roster === 'changed' ? 'It was still there, but our name or our five changed' : 'We still do', dead: 'We rarely do now', unclear: 'It is unclear if we still do' }[h.state]
  return `${now}: ${rate(h.later)}, ${span(h.later)}. ${lastSeen(h.boxes, 'later')}.`
}
