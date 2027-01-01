import type { Count } from '@duck/contracts'
import type { Call } from './depth.ts'
import { OFTEN } from './rule.ts'

// The low end clears the scoring line, or clears it by another 20 points.
// Fix both edges before scoring so a bad result cannot move a call.
const SURE = OFTEN / 100
const SUREST = 0.6
const MIN_CALLS = 10

export const cameTrue = (c: Call, hits = c.later.hits) => 100 * hits >= OFTEN * c.later.rounds
export const confidence = (c: Call) => c.low >= SUREST ? 'surest' : c.low >= SURE ? 'sure' : 'less sure'

export function combined(calls: Call[], part: 'early' | 'later'): Count {
  const total = { hits: 0, rounds: 0, series: 0, from: '', to: '' }
  for (const call of calls) {
    const c = call[part]
    total.hits += c.hits
    total.rounds += c.rounds
    total.series += c.series
    if (!total.from || c.from < total.from) total.from = c.from
    if (c.to > total.to) total.to = c.to
  }
  return total
}

export function groups(calls: Call[]) {
  return (['surest', 'sure', 'less sure'] as const).map(label => {
    const rows = calls.filter(c => confidence(c) === label)
    const n = rows.length
    const won = rows.filter(c => cameTrue(c)).length
    const early = combined(rows, 'early')
    const later = combined(rows, 'later')
    const rates = n < MIN_CALLS ? null : {
      average: rows.reduce((sum, c) => sum + c.early.hits / c.early.rounds, 0) / n,
      actual: later.hits / later.rounds,
    }
    return { label, n, won, early, later, rates }
  })
}
