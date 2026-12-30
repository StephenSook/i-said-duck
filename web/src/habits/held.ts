import fixture from '../../../content/made-up/habits.json' with { type: 'json' }
import { checkPublishedResults } from '../../../scripts/check_facts.ts'
import { day } from '../ui/words.ts'

export function countHeld(habits: readonly { state: string; later: { from: string; to: string } }[]) {
  const dates = habits.flatMap(({ later }) => [later.from, later.to]).filter(Boolean).sort()
  return {
    held: habits.filter(({ state }) => state === 'alive').length,
    faded: habits.filter(({ state }) => state === 'dead').length,
    unclear: habits.filter(({ state }) => state === 'unclear').length,
    total: habits.length,
    from: dates[0],
    to: dates.at(-1),
  }
}

export function madeUpHabitResult() {
  // Vite calls this while preparing the results for /how, before writing any files.
  checkPublishedResults()
  if (!fixture.madeUp) throw new Error('Expected made-up habits.')
  const { held, total, from, to } = countHeld(fixture.habits)
  const dates = from && to ? `, ${day(from)} to ${day(to)}` : ''
  return `${held} of ${total} made-up habits still held in later matches${dates}.`
}
