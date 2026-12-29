import { expect, test } from 'vitest'
import phone from '../../../content/made-up/practices.json'
import { firstWords } from '../ui/Sentence.tsx'
import { openingFor } from './opening.ts'
import { examples } from './courtyard.ts'

test('both phone apps use the same practice order, first pair words and dated counts as the website', () => {
  expect(examples.length).toBeGreaterThan(1)
  expect(phone.madeUp).toBe(true)
  expect(phone.examples).toEqual(examples.map(({ world, habits, scenes }) => {
    const { habitId, scene } = scenes[0]!
    const opening = openingFor(scene.id)
    expect(opening.goal.how).toBe('clear-with-ability')
    const habit = habits.find(h => h.id === habitId)!
    const { team, early, later, others } = habit
    return {
      map: world.name, team, habitId, rounds: scenes.map(r => r.scene.id),
      words: opening.pair?.words ?? firstWords(habit), early, later, others,
    }
  }))
})
