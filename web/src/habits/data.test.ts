import { expect, test } from 'vitest'
import { countOf } from './count.ts'
import { join } from './join.ts'
import { files, shipped } from './testing.ts'

test('the made-up files join into one set, and it says it is made up', () => {
  const data = shipped()
  expect(data.madeUp).toBe(true)
  expect(data.habits).toHaveLength(8)
  expect(Object.keys(data.worlds).sort()).toEqual(['Pondside', 'courtyard', 'rooftops'])
  expect(data.ready).toEqual(['geese-pondside-alarm', 'swans-pondside-alarm'])
})

test('every shipped count is the count of its boxes', () => {
  for (const h of shipped().habits) for (const part of ['early', 'later'] as const) expect(countOf(h.boxes, part)).toEqual(h[part])
})

test('one count that differs from its boxes stops everything', () => {
  const raw = files()
  raw.season.habits[0]!.early.hits += 1
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a missing date or series that differs from the boxes stops everything too', () => {
  const raw = files()
  raw.season.habits[1]!.later.to = '2031-12-31'
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a weapon view whose parts do not add up stops everything', () => {
  const raw = files()
  raw.weapons.weapons[0]!.kept += 1
  expect(() => join(raw)).toThrow(/do not match/)
})

test('a single counted file in the made-up set stops the whole season', () => {
  const raw = files()
  raw.season.madeUp = false
  expect(() => join(raw)).toThrow(/do not match/)
})

test('each habit keeps what its own file says about being made up', () => {
  const raw = files()
  raw.season.madeUp = false
  const { habitMadeUp } = join(raw)
  for (const h of raw.season.habits) expect(habitMadeUp[h.id], h.id).toBe(false)
  for (const h of raw.pond.habits) expect(habitMadeUp[h.id], h.id).toBe(true)
})
