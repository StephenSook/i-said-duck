import { expect, test } from 'vitest'
import saved from '../content/made-up/card-goals.json' with { type: 'json' }
import { sample } from './card_goals.ts'

test('the shared cards match the generator and cover all seats and both plans', () => {
  expect(saved).toEqual(sample)
  expect(saved.madeUp).toBe(true)
  expect(saved.live.map(r => r.card.who)).toEqual(['Everyone', 'Everyone', "Coach's pick: Seat 2"])
  for (const row of saved.live) expect(row.mine).toHaveLength(5)
  expect(new Set(saved.solo.map(r => r.team))).toEqual(new Set([null, 'a way around', 'no ability here']))
})
