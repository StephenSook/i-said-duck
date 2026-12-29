import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { PLANTS } from './ide_rule_plants.ts'
import { PROFILE, badLines } from './ide_rule_plain.ts'

const sourceFor = (plants: readonly (readonly [string, string])[]) =>
  ["import type { Count } from '@duck/contracts'", ...plants.map(([, line]) => line)].join('\n') + '\n'

test('the profile rule finds six planted mistakes and leaves four good lines', () => {
  let caught = 0
  let good = 0
  for (const [file, plants] of Object.entries(PLANTS)) {
    const found = badLines(`web/src/habits/${file}`, sourceFor(plants))
    expect(found).toEqual(plants.flatMap(([kind], index) => kind === 'bad' ? [index + 2] : []))
    caught += found.length
    good += plants.filter(([kind]) => kind === 'good').length
  }
  expect(caught).toBe(6)
  expect(good).toBe(4)
  expect(badLines('web/src/habits/multiline.ts', 'const line = `They did it\n${c.hits} times.`')).toEqual([1])
})

test('web/src has no lines that break the rule and at least 100 files were read', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'web/src'], { encoding: 'utf8' })
    .split('\0').filter((file) => /\.[jt]sx?$/.test(file))
  const problems: string[] = []
  let read = 0
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    read++
    for (const line of badLines(file, text)) problems.push(`${file}:${line}`)
  }
  expect(read, `Only ${read} web/src files were read`).toBeGreaterThanOrEqual(100)
  expect(problems).toEqual([])
})

const change = (from: RegExp, to: string) => {
  const changed = PROFILE.replace(from, to)
  expect(changed).not.toBe(PROFILE)
  return changed
}

test('a pattern in the profile that matches nothing lets its mistakes through, so the patterns do come from there', () => {
  const profile = change(/(regexp=")[^"]*"/, '$1(?!)"')
  const missed = Object.entries(PLANTS).flatMap(([file, plants]) => {
    const found = badLines(file, sourceFor(plants), profile)
    return plants.flatMap(([kind], index) => kind === 'bad' && !found.includes(index + 2) ? [`${file}:${index + 2}`] : [])
  })
  expect(missed).toEqual(['planted.ts:2', 'planted.tsx:2'])
})

test('a missing or broken pattern stops the check', () => {
  expect(() => badLines('planted.ts', '', change(/ regexp="[^"]+"/, ''))).toThrow('The inspection profile must have three searches')
  expect(() => badLines('planted.ts', '', change(/regexp="[^"]+"/, 'regexp="("'))).toThrow('The inspection profile has a regexp that cannot be used')
})
