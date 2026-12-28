import { expect, test } from 'vitest'
import saved from '../content/made-up/called-seat.json' with { type: 'json' }
import { sample } from './called_seat.ts'

test('the shared seat calls match the generator and cover both answers', () => {
  expect(saved).toEqual(sample)
  expect(saved.madeUp).toBe(true)
  expect(new Set(saved.cases.map(row => row.seat))).toEqual(new Set([1, 2, 3, 4, 5, null]))
})
