import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { guessRange, readerReport } from '../../../scripts/count_reader.ts'

it('scores only practice answers and includes those with zero hits', () => {
  const a = { seats: [], usedAbility: [], plans: 1, unsure: false }
  const b = { ...a, unsure: true }
  const c = { ...a, plans: 2 }
  expect(guessRange([a, b, b], [a, a, c, c, c])).toBe('Repeating one practice answer scored between 0 and 2 out of 5.')
  expect(guessRange([a, b], [a, a, b])).toBe('Repeating one practice answer scored between 1 and 2 out of 3.')
})

it('shows the range computed from the same drawings as the average', () => {
  const { range } = readerReport()
  expect(range).toMatch(/^Repeating one practice answer/)
  expect(JSON.parse(readFileSync(new URL('./reader-range.json', import.meta.url), 'utf8'))).toEqual({ madeUp: true, range })
})
