import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import constants from '../constants.json' with { type: 'json' }

const COPIED = /\b\w*speed\w*["']?\s*[:=]\s*\d/i

it('no code copies a running speed, because Task 5 will change them', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.ts', '*.tsx', '*.rs'], { encoding: 'utf8' }).split('\n')
    .filter((f) => f && !/\.test\.|\/test\//.test(f))
  expect(files.length).toBeGreaterThan(10)
  expect(files.filter((f) => COPIED.test(readFileSync(f, 'utf8')))).toEqual([])
  expect(COPIED.test(`const topSpeed = ${constants.topSpeed}`)).toBe(true)
})
it('the speeds make sense together', () => expect(constants.topSpeed).toBeGreaterThan(constants.runSpeed))
