import type { Habit, RoundBox } from '@duck/contracts'
import { date } from '../ui/date.ts'
import { countOf, type Box, type Look, type Part } from './count.ts'
import type { HabitData } from './join.ts'
import { LATER_ROUNDS } from './rule.ts'

const matchDay = (b: RoundBox) => JSON.stringify([b.date, b.opponent])
const round = (b: RoundBox) => JSON.stringify([b.date, b.opponent, b.roundNumber])
const lineup = (b: RoundBox) => JSON.stringify([...b.comp].sort())
const hasAgent = (b: RoundBox, h: Habit) => b.agent === h.agent && b.comp.includes(h.agent) &&
  b.comp.every(name => name.trim()) && new Set(b.comp).size === b.comp.length

/** Match labels restart in each habit. Use them only to rule out a second match that fits.
 * Check for ties before applying filters, but never consult unopened matches. */
export function sameRounds(habit: Habit, data: HabitData, later: boolean) {
  const allow = data.permissions
  if (allow && (!allow.dates || !allow.opponents || !allow.singleRounds)) return []
  const here = data.habits.filter(h => h.team === habit.team && h.map === habit.map && h.side === habit.side)
  if (here.length < 2) return []
  const unclear = new Set<string>()
  const index = (h: Habit) => {
    const matches = new Map<string, string>()
    const rounds = new Map<string, RoundBox | null>()
    for (const b of h.boxes) {
      if (!later && b.part === 'later') continue
      if (!date(b.date) || !b.opponent?.trim() || !b.match) continue
      const day = matchDay(b)
      if (matches.has(day) && matches.get(day) !== b.match) unclear.add(day)
      matches.set(day, b.match)
      if (b.roundNumber === null) continue
      const key = round(b)
      rounds.set(key, hasAgent(b, h) && !rounds.has(key) ? b : null)
    }
    return rounds
  }
  const own = index(habit)
  return here.filter(h => h.id !== habit.id).map(other => {
    const rounds = index(other)
    function find(b: RoundBox) {
      if (!later && b.part === 'later') return
      const key = round(b)
      const second = rounds.get(key)
      if (own.get(key) && second && !unclear.has(matchDay(b)) &&
        b.event === second.event && b.patch === second.patch && lineup(b) === lineup(second)) return second
    }
    return { other, find }
  })
}

export function devicePairs(habit: Habit, boxes: Box[], data: HabitData, look: Look) {
  const device = (h: Habit) => data.abilities.some(a => a.ability === h.ability && a.agent === h.agent && a.recorded && a.kind === 'device')
  if (!device(habit)) return []
  const parts: Part[] = look.later ? ['early', 'later'] : ['early']
  return sameRounds(habit, data, look.later).flatMap(({ other, find }) => {
    if (!device(other) || other.ability === habit.ability) return []
    const rows = parts.flatMap(part => {
      const shared: RoundBox[] = []
      const without: RoundBox[] = []
      for (const b of boxes) {
        if (b.part !== part) continue
        const second = find(b)
        if (!second || second.part !== part || (look.patch && second.patch !== look.patch) ||
          (look.weapon && second.weapon !== look.weapon)) continue
        const hit = second.hit && (!look.when || second.window === look.when)
        shared.push({ ...b, hit: b.hit && hit })
        if (!b.hit) without.push({ ...b, hit })
      }
      if (shared.length < LATER_ROUNDS) return []
      return [{ part, both: countOf(shared), without: countOf(without), shared }]
    })
    return rows.length ? [{ other, rows }] : []
  }).sort((a, b) => Number(a.rows[0]!.part === 'later') - Number(b.rows[0]!.part === 'later') ||
    b.rows[0]!.both.hits - a.rows[0]!.both.hits || a.other.ability.localeCompare(b.other.ability)).slice(0, 3)
}

export function newestFive(habit: Habit, data: HabitData) {
  if (data.permissions?.dates === false || data.permissions?.singleRounds === false) return
  const days = new Map<string, string[] | null>()
  let latest = ''
  for (const h of data.habits) {
    if (h.team !== habit.team || h.map !== habit.map) continue
    const last = data.lastMatch?.[h.id]?.date
    if (last && last > latest) latest = last
    for (const b of h.boxes) {
      if (!date(b.date)) continue
      if (b.date > latest) latest = b.date
      if (b.comp.length !== 5 || !hasAgent(b, h)) continue
      // Two different fives on the same date have no reliable order.
      const known = days.get(b.date)
      if (known === undefined) days.set(b.date, b.comp)
      else if (known && !known.every(agent => b.comp.includes(agent))) days.set(b.date, null)
    }
  }
  if (!latest) return
  const newest = [...days.keys()].sort().reverse().find(d => days.get(d))
  const five = newest && { date: newest, agents: days.get(newest)! }
  return { five, missing: latest !== newest && latest }
}
