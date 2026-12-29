import { expect, it } from 'vitest'
import { seatPaths } from './seatPaths.ts'

const sample = { madeUp: true, arrows: [1, 2, 3, 4, 5].map(seat => ({
  seat, path: [{ x: seat, y: 2 }, { x: seat + 2, y: 6 }],
})) }
const mine = sample.arrows[4]!
const clean = { type: 'view', view: { phase: 'drawing', mine, round: { notes: { spot: [{ x: 2, y: 3 }] } } } }

it('finds a planted path even in an extra field without a seat number', () => {
  const planted = { type: 'welcome', extra: [{ copy: sample.arrows[2]!.path }] }
  expect(seatPaths([planted, clean, planted], sample.arrows, 5)).toEqual([3])
})

it('counts neither the map nor the private arrow as another seat', () => {
  expect(seatPaths([clean, clean], sample.arrows, 5)).toEqual([])
})

it('flags a path labelled with another seat even if its points changed', () => {
  const other = { seat: 2, path: [{ x: 3, y: 1 }, { x: 7, y: 3 }] }
  expect(seatPaths([{ extra: other }], sample.arrows, 5)).toEqual([2])
})

it('does not pass an empty inbox', () => {
  expect(seatPaths([], sample.arrows, 5)).toBeNull()
})

it('counts all five distinct paths in the reveal, including yours', () => {
  const show = { type: 'view', view: { phase: 'revealed', now: { answers: sample.arrows } } }
  expect(seatPaths([show], sample.arrows)).toEqual([1, 2, 3, 4, 5])
})
