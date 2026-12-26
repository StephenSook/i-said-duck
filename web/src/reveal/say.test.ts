import type { Answer, Point, Seat } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { expect, it } from 'vitest'
import { countPlans, goalLine, openLine, spotLine } from './say.ts'

const spot: Point[] = [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 6 }, { x: 20, y: 6 }]
const go = (seat: Seat, x: number, y: number, leaveAt = 0): Answer => ({ seat, roundId: 'r', path: [{ x: 2, y: 3 }, { x, y }], leaveAt, stamp: null, endLevel: 0 })
const read = (list: Answer[], entryAt: number) => ({ reading: readArrows(list, spot, [], entryAt), entryAt, goals: [] })

it('says who gets there, and why not', () => {
  expect(spotLine(read([go(1, 23, 3), go(2, 2, 30)], 10))).toBe('Only seat 1 gets there in time.')
  expect(spotLine(read([go(1, 23, 3), go(2, 23, 3)], 10))).toBe('2 people go to the same spot.')
  expect(spotLine(read([go(1, 2, 30)], 10))).toBe('Nobody goes to that spot.')
  expect(spotLine(read([go(1, 23, 3, 9)], 10))).toBe('Right place, but the entry gets there first.')
  expect(spotLine(read([go(1, 20.1, 3)], 10))).toBe('Too close to call.')
})
it('counts plans with the right word', () => {
  expect(countPlans(read([go(1, 23, 3)], 10).reading)).toBe('1 person, 1 plan.')
  expect(countPlans(read([go(1, 23, 3), go(2, 2, 30)], 10).reading)).toBe('2 people, 2 plans.')
})
it('never blames a player', () => {
  const r = read([go(1, 2, 30)], 10)
  expect(goalLine({ ...r, goals: [{ who: 'one', how: 'clear-with-ability', grade: 'best' }] })).toContain('The words left this open.')
  expect(openLine(r.reading)).toBe('The spot stays open for 10 s after the entry comes.')
})
