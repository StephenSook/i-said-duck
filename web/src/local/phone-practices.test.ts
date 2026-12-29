import { expect, test } from 'vitest'
import openings from '../../../content/made-up/openings.json'
import phone from '../../../content/made-up/practices.json'
import { firstWords } from '../ui/Sentence.tsx'
import { openingFor } from './opening.ts'
import { readLink } from './useSteps.ts'
import { ourTurret } from '../us.ts'
import { examples, practice } from './courtyard.ts'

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

test('the shared phone openings match both directions of every web pair', () => {
  const maps = [...examples, practice(ourTurret)]
  expect(openings.madeUp).toBe(true)
  expect(openings.pairs).toHaveLength(6)
  const ids = maps.flatMap(map => map.scenes.map(r => r.scene.id))
  expect(new Set(ids).size).toBe(12)
  expect(openings.pairs.flatMap(pair => pair.rounds).sort()).toEqual(ids.sort())
  for (const { scenes, habits } of maps) {
    for (const { scene, habitId, similarId } of scenes) {
      const { pair, goal } = openingFor(scene.id)
      const habit = habits.find(h => h.id === habitId)!
      expect(pair!.rounds).toEqual(expect.arrayContaining([scene.id, similarId]))
      expect(pair!.why.trim()).not.toBe('')
      const words = pair!.words ?? `Somebody clear the ${habit.ability.toLowerCase()} before we go in.`
      const link = readLink('#' + new URLSearchParams({ round: scene.id, words }))!
      expect(link.goals).toEqual([goal])
      expect(goal.how).toBe(pair!.how)
      if (!pair!.words) expect(firstWords(habit)).toBe(words)
      const same = scenes.filter(r => r.habitId === habitId)
      expect(Boolean(pair!.place)).toBe(same.length === 4)
    }
  }
})
