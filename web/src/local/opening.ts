import openings from '../../../content/made-up/openings.json' with { type: 'json' }
import type { Habit } from '@duck/contracts'
import { selected } from '../source/index.ts'
import { GOALS } from '../ui/words.ts'

// The bundled practice has its own early notes. Neither listed season note has a bundled round.
export function oldSetup(habit: Habit) {
  return habit.state === 'dead' && (!selected || selected.data.oldNotes?.some(n => n.habitId === habit.id))
}

// Another season can reuse a round id without sharing its map or its goal.
export function openingFor(sceneId: string) {
  const pair = (selected ? selected.pairs : openings.pairs)?.find(p => p.rounds.includes(sceneId))
  const goal = GOALS.find(g => g.goal.how === pair?.how) ?? GOALS[0]!
  return { pair, index: GOALS.indexOf(goal), goal: goal.goal }
}
