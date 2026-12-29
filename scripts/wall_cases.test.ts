import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sample } from './wall_cases.ts'

it('keeps the phone cases in sync with throughWall', () => {
  const file = readFileSync('content/made-up/wall-cases.json', 'utf8')
  expect(Buffer.byteLength(file)).toBeLessThan(200_000)
  expect(file).toBe(JSON.stringify(sample, null, 2) + '\n')
  expect(sample.madeUp).toBe(true)
  for (const map of sample.maps) {
    expect(new Set(map.cases.map(row => row.throughWall))).toEqual(new Set([true, false]))
  }
  const chains = sample.maps.flatMap(map => map.cases.filter(row => row.name.startsWith('chain')))
  expect(chains.length).toBeGreaterThan(1)
  expect(chains.every(row => row.throughWall)).toBe(true)
})
