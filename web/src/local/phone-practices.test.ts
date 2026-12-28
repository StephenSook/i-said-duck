import { expect, test } from 'vitest'
import phone from '../../../content/made-up/practices.json'
import { firstWords } from '../ui/Sentence.tsx'
import { examples } from './courtyard.ts'

test('both phone apps use the same practice order, words and dated counts as the website', () => {
  expect(examples.length).toBeGreaterThan(1)
  expect(phone.madeUp).toBe(true)
  expect(phone.examples).toEqual(examples.map(({ world, habits, scenes }) => {
    const habitId = scenes[0]!.habitId
    const habit = habits.find(h => h.id === habitId)!
    const { team, early, later, others } = habit
    return {
      map: world.name, team, habitId, rounds: scenes.map(r => r.scene.id),
      words: firstWords(habit), early, later, others,
    }
  }))
})
