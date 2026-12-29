import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { leakCounts } from './leaks.ts'

const readme = readFileSync('server/plants/README.md', 'utf8')

it('reads the leak table and stops when one row disagrees with its count sentences', () => {
  const counts = leakCounts(readme)
  expect(counts).toMatchObject({
    date: 'December 28, 2026',
    first: {
      leaks: { caught: 9, total: 20 },
      views: { caught: 8, total: 10 },
      overall: { caught: 17, total: 30 },
    },
    second: {
      leaks: { caught: 20, total: 20 },
      views: { caught: 10, total: 10 },
      overall: { caught: 30, total: 30 },
    },
  })

  const changed = readme.replace(
    'S1 | Every screen gets a message the moment somebody locks | caught | caught',
    'S1 | Every screen gets a message the moment somebody locks | **missed** | caught',
  )
  expect(changed).not.toBe(readme)
  expect(() => leakCounts(changed)).toThrow('Plant table counts do not match the count sentences above it.')
})
