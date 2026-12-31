import type { Habit, Point } from '@duck/contracts'
import { smallSample } from './count.ts'
import type { HabitData } from './join.ts'
import { LATER_ROUNDS, METRES } from './rule.ts'
import { near, rate, verb } from './say.ts'

// Older files have one rounded position per round. Count nearby metres once per distinct position.
function fromBoxes(habit: Habit, part: 'early' | 'later') {
  const cells = new Map<string, { at: Point; hits: number }>()
  for (const b of habit.boxes) {
    if (b.part !== part || b.hit || !b.stood) continue
    const key = JSON.stringify([b.stood.x, b.stood.y])
    const cell = cells.get(key)
    if (cell) cell.hits++
    else cells.set(key, { at: b.stood, hits: 1 })
  }
  let best = null
  for (const { at } of cells.values()) {
    let hits = 0
    for (let x = -METRES; x <= METRES; x++) for (let y = -METRES; y <= METRES; y++) {
      if (x * x + y * y <= METRES ** 2) hits += cells.get(JSON.stringify([at.x + x, at.y + y]))?.hits ?? 0
    }
    if (!best || hits > best.hits) best = { at, hits }
  }
  return best
}

/** Where they went once a habit was gone. Only a spot that is busier than the old one, in a third of the rounds or more, is worth a look first. */
export function went(h: Habit, data: HabitData) {
  const spot = h.state === 'dead' && !smallSample(h) && h.later.from && h.later.rounds >= LATER_ROUNDS ? nextSpot(h, data, 'later') : null
  if (!spot || spot.hits <= h.later.hits || spot.hits * 3 < h.later.rounds) return ''
  const often = rate({ ...h.later, hits: spot.hits })
  return `Later they ${verb(h, data)} it most near ${near(spot.at, h.map, data)}, in ${often}. Check there first.`
}

/** The busiest spot in the rounds without the ability here. */
export function nextSpot(habit: Habit, data: HabitData, part: 'early' | 'later') {
  const row = data.depth?.next?.[habit.id]
  return row ? row[part] : fromBoxes(habit, part)
}
