import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { dates, habitLine, readable, share } from './words.ts'

it('every habit sentence carries its count and dates', () => {
  expect(madeUp.habits.length).toBeGreaterThan(2)
  for (const h of madeUp.habits) expect(habitLine(h)).toMatch(/\d+ of \d+ rounds, \w+ \d+, \d{4} to \w+ \d+, \d{4}\./)
})
it('counts in the made-up habits match their boxes', () => {
  for (const h of madeUp.habits) for (const part of ['early', 'later'] as const) {
    const boxes = h.boxes.filter((b) => b.part === part)
    expect(boxes.length).toBe(h[part].rounds)
    expect(boxes.filter((b) => b.hit).length).toBe(h[part].hits)
  }
})
it('dates read like dates, wherever they sit in a sentence, and the day never slips by a time zone', () => {
  expect(readable('Set here in 30 of 50 rounds, 2030-01-10 to 2030-04-01.')).toBe('Set here in 30 of 50 rounds, Jan 10, 2030 to Apr 1, 2030.')
  expect(readable('No date here. Code 12-34.')).toBe('No date here. Code 12-34.')
  const count = { hits: 3, rounds: 10, series: 2, from: '2030-12-31', to: '2031-01-01' }
  expect(`${share(count)}, ${dates(count)}`).toBe('3 of 10 rounds, Dec 31, 2030 to Jan 1, 2031')
  expect(dates({ ...count, to: count.from })).toBe('Dec 31, 2030')
})
