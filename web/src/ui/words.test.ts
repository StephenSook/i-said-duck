import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { habitLine } from './words.ts'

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
