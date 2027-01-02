import { afterEach, expect, it } from 'vitest'
import { dayEnds, roomsAgain } from './roomsAgain.ts'

const zone = process.env.TZ
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone })

// The hours are UTC hours of one made-up December day. 26 is two in the morning of the next one.
it.each([
  ['America/New_York', 16, '7:00 PM'],
  ['America/New_York', 26, '7:00 PM tomorrow'],
  ['America/Los_Angeles', 18, '4:00 PM'],
  ['Asia/Kolkata', 20, '5:30 AM'],
  ['Asia/Kolkata', 10, '5:30 AM tomorrow'],
  ['UTC', 23.99, '12:00 AM tomorrow'],
])('in %s at UTC hour %s new rooms open at %s', (tz, hour, said) => {
  process.env.TZ = tz
  const now = Date.UTC(2026, 11, 10) + hour * 3_600_000
  expect(roomsAgain(dayEnds(now), now).replace(/\u202f/g, ' ')).toBe(said)
})

it('keeps the time it was given on a page left open, and ends with it', () => {
  process.env.TZ = 'America/New_York'
  const opens = dayEnds(Date.UTC(2026, 11, 10, 3))
  expect(opens).toBe(Date.UTC(2026, 11, 11))
  expect(roomsAgain(opens, opens - 1)).not.toBe('')
  expect(roomsAgain(opens, opens)).toBe('')
  expect(roomsAgain(opens, opens + 3_600_000)).toBe('')
})
