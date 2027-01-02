import type { Habit } from '@duck/contracts'
import { date } from '../ui/date.ts'
import { countOf, smallSample, strongest } from './count.ts'
import { LATER_ROUNDS } from './rule.ts'
import type { HabitData } from './join.ts'
import { action, day, lastSeen, rate, span } from './say.ts'

export { smallSample }

export function matchDates(h: Habit, permissions: HabitData['permissions']) {
  if (permissions?.dates === false || permissions?.singleRounds === false) return []
  const days = [...new Set(h.boxes.map(b => b.date))]
  // A missing date would leave some of the rounds out of both counts.
  return days.every(date) ? days.sort() : []
}

export function splitRounds(boxes: Habit['boxes'], sinceDate: string) {
  const before = countOf(boxes.filter(b => b.date! < sinceDate))
  const since = countOf(boxes.filter(b => b.date! >= sinceDate))
  const few = Math.min(before.rounds, since.rounds) < LATER_ROUNDS
  const line = `${before.rounds ? rate(before) : 'No rounds to count'} before ${day(sinceDate)}. ${rate(since)} since.`
  return { before, since, line: few ? line + ' Too few rounds to tell.' : line }
}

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

export function ourChoices(data: HabitData, team: string | undefined, id: string | null) {
  const first = ourHabits(data, team)
  const ours = data.habits.filter(h => h.team === (team ?? data.ownTeam))
  const current = ours.find(h => h.id === id) ?? first[0]
  return {
    current,
    chosen: first.filter(h => h !== current),
    rest: ours.filter(h => h !== current && !first.includes(h)),
  }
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
