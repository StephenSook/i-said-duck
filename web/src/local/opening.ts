import openings from '../../../content/made-up/openings.json' with { type: 'json' }
import { selected } from '../source/index.ts'
import { GOALS } from '../ui/words.ts'

// Another season can reuse a round id without sharing its map or its goal.
export function openingFor(sceneId: string) {
  const pair = selected ? undefined : openings.pairs.find(p => p.rounds.includes(sceneId))
  const goal = GOALS.find(g => g.goal.how === pair?.how) ?? GOALS[0]!
  return { pair, index: GOALS.indexOf(goal), goal: goal.goal }
}
