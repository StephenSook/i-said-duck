import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { step, stopped, type Issue, type Run } from './live_alarm.ts'

const now = 1000 * 3_600_000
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
const files = ['live-robot.yml', 'live-robot-watch.yml'].map(name => readFileSync('.github/workflows/' + name, 'utf8'))
const [robot, watch] = files.map(yml => {
  const crons = [...yml.matchAll(/- cron: '(.*)'/g)].map(m => m[1]!)
  expect(crons).toHaveLength(1)
  expect(crons[0]).toMatch(/^\d+(,\d+)+ \* \* \* \*$/)
  const limits = [...yml.matchAll(/timeout-minutes: (\d+)/g)].map(m => Number(m[1]))
  expect(limits).toHaveLength(yml.match(/runs-on:/g)!.length)
  return { starts: crons[0]!.split(' ')[0]!.split(',').map(Number), longest: limits.reduce((a, b) => a + b) }
})
/** Minutes from each start to the next start in the list, round the hour. */
const gaps = (from: number[], to: number[]) => from.map(a => Math.min(...to.map(b => (b - a + 60) % 60 || 60)))

it('both start a few times an hour, away from the full hour, and no run can meet the next', () => {
  for (const { starts, longest } of [robot!, watch!]) {
    expect(starts.every(m => m >= 5 && m <= 55)).toBe(true)
    expect(Math.min(...gaps(starts, starts))).toBeGreaterThan(longest)
  }
  // The watcher looks once the robot is done, and is done before the robot starts again.
  expect(Math.min(...gaps(watch!.starts, robot!.starts))).toBeGreaterThanOrEqual(watch!.longest)
  for (const at of watch!.starts) expect(Math.min(...robot!.starts.map(m => (at - m + 60) % 60))).toBeGreaterThanOrEqual(robot!.longest)
  // GitHub can start one late, so a run also waits for the one before it, and never stops it.
  for (const yml of files) expect(yml).toMatch(/^concurrency:\n {2}group: live-robot(-watch)?-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false$/m)
})
it('missed starts raise no alarm: one, or all but one in three hours', () => {
  const starts = Array.from({ length: 12 }, (_, i) => run(i, (i * 20 + 19) / 60)) // the watcher looks just before the next start
  expect(stopped(starts, yes, now)).toBe(false)
  for (const missed of starts.slice(0, 9)) expect(stopped(starts.filter(r => r !== missed), yes, now)).toBe(false)
  expect(stopped(starts.slice(8), yes, now)).toBe(false)
  expect(stopped(starts.slice(9), yes, now)).toBe(true)
})
it('the address only comes from the secret, and no other key is used', () => {
  for (const yml of files) {
    expect(yml).not.toMatch(/workers\.dev/)
  }
  expect(files.join().match(/secrets\.\w+/g)).toEqual(['secrets.LIVE_URL'])
  expect(files[0]).toContain('LIVE_URL: ${{ secrets.LIVE_URL }}')
  // A pull request must not open a room on the live site. Every other run plays the six-seat round.
  expect(files[0]).toContain("WALK: ${{ github.event_name == 'pull_request' && '--solo' || '--robot' }}")
  expect(files[0]!.match(/walk_live\.ts "\$WALK" "\$LIVE_URL"/g)).toHaveLength(2)
  // The second alarm looks for these two names.
  expect(files[0]).toMatch(/^ {2}alarm:$/m)
  expect(files[1]).toMatch(/ROBOT: live-robot\.yml$/m)
})
