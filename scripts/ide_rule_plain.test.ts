import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { PLANTS } from './ide_rule_plants.ts'
import { badLines } from './ide_rule_plain.ts'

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

test('a copied profile with a no-match pattern reports the planted mistakes it misses', () => {
  const profile = readFileSync('.idea/inspectionProfiles/Project_Default.xml', 'utf8')
  const changedProfile = profile.replace(/(regexp=")[^"]*"/, '$1(?!)"')
  expect(changedProfile).not.toBe(profile)

  const dir = mkdtempSync(join(tmpdir(), 'duck-plain-rule-'))
  const cwd = process.cwd()
  try {
    const profileDir = join(dir, '.idea/inspectionProfiles')
    mkdirSync(profileDir, { recursive: true })
    writeFileSync(join(profileDir, 'Project_Default.xml'), changedProfile)
    process.chdir(dir)
    const missed: string[] = []
    for (const [file, plants] of Object.entries(PLANTS)) {
      const found = new Set(badLines(join(dir, file), sourceFor(plants)))
      plants.forEach(([kind], index) => {
        if (kind === 'bad' && !found.has(index + 2)) missed.push(`${file}:${index + 2}`)
      })
    }
    const checkPlants = () => {
      if (missed.length) throw Error(`Plain check missed ${missed.length} planted mistakes: ${missed.join(', ')}`)
    }
    expect(missed).toEqual(['planted.ts:2', 'planted.tsx:2'])
    expect(checkPlants).toThrow('Plain check missed 2 planted mistakes')
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a missing or invalid profile pattern stops with a plain message', () => {
  const profile = readFileSync('.idea/inspectionProfiles/Project_Default.xml', 'utf8')
  const dir = mkdtempSync(join(tmpdir(), 'duck-plain-rule-'))
  const cwd = process.cwd()
  try {
    const profileDir = join(dir, '.idea/inspectionProfiles')
    mkdirSync(profileDir, { recursive: true })
    process.chdir(dir)
    writeFileSync(join(profileDir, 'Project_Default.xml'), profile.replace(/ regexp="[^"]+"/, ''))
    expect(() => badLines('planted.ts', '')).toThrow('The inspection profile must have three searches')
    writeFileSync(join(profileDir, 'Project_Default.xml'), profile.replace(/regexp="[^"]+"/, 'regexp="("'))
    expect(() => badLines('planted.ts', '')).toThrow('The inspection profile has a regexp that cannot be used')
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})