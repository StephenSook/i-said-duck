import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { step, stopped, type Issue, type Run } from './live_alarm.ts'

const now = Date.parse('2000-01-02T00:00:00Z')
const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
const issue = (hours: number): Issue => ({ number: 1, title: 'made up', updated_at: ago(hours) })
const run = (id: number, hours: number): Run => ({ id, updated_at: ago(hours) })
const yes = () => true

it('opens one alarm, repeats it after six hours, and closes it when all is well', () => {
  expect(step(undefined, true, now)).toBe('open')
  expect(step(issue(1), true, now)).toBe('nothing')
  expect(step(issue(6), true, now)).toBe('remind')
  expect(step(issue(1), false, now)).toBe('close')
  expect(step(undefined, false, now)).toBe('nothing')
})
it('a robot that is silent for three hours stopped, and no runs at all is not a pass', () => {
  expect(stopped([run(1, 2.9)], yes, now)).toBe(false)
  expect(stopped([run(1, 3)], yes, now)).toBe(true)
  expect(stopped([], yes, now)).toBe(true)
})
it('a robot that runs but cannot send its alarm stopped too', () => {
  expect(stopped([run(2, 0.5), run(1, 1.5)], id => id === 1, now)).toBe(false)
  expect(stopped([run(2, 0.5), run(1, 1.5)], () => false, now)).toBe(true)
})
it('both workflows run every hour, and the address only comes from the secret', () => {
  const files = ['live-robot.yml', 'live-robot-watch.yml'].map(name => readFileSync('.github/workflows/' + name, 'utf8'))
  for (const yml of files) {
    expect(yml).toMatch(/- cron: '\d+ \* \* \* \*'/)
    expect(yml).not.toMatch(/workers\.dev/)
  }
  expect(files[0]).toContain('LIVE_URL: ${{ secrets.LIVE_URL }}')
  // The second alarm looks for these two names.
  expect(files[0]).toMatch(/^ {2}alarm:$/m)
  expect(files[1]).toContain('ROBOT: live-robot.yml')
})
