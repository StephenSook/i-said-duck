import { expect, test } from 'vitest'
import { countHeld, madeUpHabitResult } from './held.ts'

test('only alive habits count as held and all later matches set the date range', () => {
  expect(countHeld([
    { state: 'dead', later: { from: '2030-06-01', to: '2030-07-01' } },
    { state: 'alive', later: { from: '2030-05-01', to: '2030-06-01' } },
    { state: 'unclear', later: { from: '2030-04-01', to: '2030-05-01' } },
  ])).toEqual({ held: 1, faded: 1, unclear: 1, total: 3, from: '2030-04-01', to: '2030-07-01' })
})

test('the made-up fixture gives a dated result', () => {
  expect(madeUpHabitResult()).toBe('1 of 3 made-up Pondside habits still held in later matches, May 10, 2030 to Jun 10, 2030.')
})
