import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { joinParts } from './check_jobs.ts'

test('a missing part of a split job is noticed, for every part GitHub runs', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
  const parts = ci.match(/part: \[([\d, ]+)\]/)![1]!.split(', ')
  expect(ci).toContain(`--shard=\${{ matrix.part }}/${parts.length}`)
  expect(ci).toContain(`if: matrix.part == ${parts.length}`)
  const look = ['laptop', 'phone', 'small-phone'].map(size => `look (${size})`)
  const all = [...parts.map(part => `browser (${part})`), ...look]
  expect(Object.values(joinParts(all.map(name => [name, 'success']))).every(result => result === 'success')).toBe(true)
  for (const gone of all) {
    const rest = all.filter(name => name !== gone).map((name): [string, string] => [name, 'success'])
    expect(Object.values(joinParts(rest)), gone).toContain('missing')
  }
})
