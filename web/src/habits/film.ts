import type { Habit } from '@duck/contracts'
import type { HabitData } from './join.ts'
import { day, nice, plain } from './say.ts'

/** A match counts as "with" if even one round had it. Never order ties by a match code. */
export function turn(h: Habit) {
  if (h.state !== 'dead' && h.later.hits * h.early.rounds >= h.early.hits * h.later.rounds) return
  const matches = new Map<string, { date: string; opponent: string; hit: boolean }>()
  for (const b of h.boxes) {
    if (!b.date || !b.opponent?.trim()) return
    const prev = matches.get(b.match)
    if (prev && (prev.date !== b.date || prev.opponent !== b.opponent)) return
    matches.set(b.match, { date: b.date, opponent: b.opponent, hit: b.hit || !!prev?.hit })
  }
  const rows = [...matches.values()].sort((a, b) => a.date.localeCompare(b.date))
  const i = rows.findIndex(m => !m.hit)
  if (i < 1 || rows.slice(i).some(m => m.hit)) return
  const last = rows[i - 1]!
  const first = rows[i]!
  if (last.date === first.date || rows[i - 2]?.date === last.date || rows[i + 1]?.date === first.date) return
  return [`Last match with it: ${day(last.date)}, ${last.opponent}`,
    `First match without it: ${day(first.date)}, ${first.opponent}`]
}

export function question(h: Habit, data: HabitData, gone: boolean) {
  const thing = plain(h.ability)
  const info = data.abilities.find(a => a.ability === h.ability)
  if (gone) return `Where did ${nice(h.agent)} ${info?.placed ? 'set' : 'use'} the ${thing} instead, if anywhere?`
  switch (info?.kind) {
    case 'device': return `Is the ${thing} down before anyone looks around the corner?`
    case 'recon': return `Who can the ${thing} spot from here?`
    case 'smoke': return `Which view does the ${thing} block?`
    case 'stall': return `Does anyone stop or turn back when the ${thing} goes off?`
    case 'flash': return `Who turns away from the ${thing}?`
    default: return `When does ${nice(h.agent)} use the ${thing}?`
  }
}
