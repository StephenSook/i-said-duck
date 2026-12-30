import { expect, it } from 'vitest'
import { opensAt } from './clock.ts'

it('waits for the time of the room, and never more than 30 seconds on a slow computer clock', () => {
  const now = Date.parse('2030-01-10T10:00:00Z')
  const at = (seconds: number) => new Date(now + seconds * 1000).toISOString()
  expect(opensAt(at(12), now)).toBe(now + 12_000)
  expect(opensAt(at(3600), now)).toBe(now + 30_000)
  expect(opensAt(at(-5), now)).toBe(now - 5_000)
})
