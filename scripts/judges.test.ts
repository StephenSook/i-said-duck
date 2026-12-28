import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkHistory, judgeGuide, judgeTasks, unfinished } from './judges.ts'
import guide from '../web/src/judges/guide.json'

const first = 'abcdef1'
const second = 'bcd2345'
const row = (tool: string, commit: string, change = 'Fixed the label.') =>
  `| 2030-01-02 | Label the map | ${tool} | Codex | ${change} | ${commit} is the first version |`
const log = [row('Outside Air', ''), row('Air, from the command line', first), row('Junie', second)].join('\n')
const records = { 'map.md': `Commits: ${first}\nAfter the agent: its version was ${second}.` }
const history = [first, second].map(id => id.padEnd(40, '0'))
const showcase = [first, second].map(id =>
  `| Add labels | Tool | [${id}](https://github.com/StephenSook/i-said-duck/commit/${id}) | Map | Code | Test |`).join('\n')
const run = (source = log, files: Record<string, string> = records, commits = history) => {
  const data = judgeTasks(source, files, showcase)
  checkHistory(data.tasks, commits)
  return data
}

describe('the judge guide', () => {
  it('matches the current sources (run node scripts/judges.ts --build to refresh)', () => {
    expect(guide).toEqual(judgeGuide())
    expect(JSON.stringify(guide)).not.toMatch(/\b(heard|landed|proved|scouting tool|wrong)\b/i)
  })

  it('counts every task but only lists Air and Junie, including two tasks in one record', () => {
    const { tasks, total, dates } = run()
    expect(total).toBe(3)
    expect(dates).toEqual(['2030-01-02'])
    expect(tasks.map(t => t.tool)).toEqual(['Air', 'Junie'])
    expect(tasks[0]).toMatchObject({ ask: 'Add labels', result: 'Label the map', change: 'Fixed the label.', record: 'map.md', commit: first })
  })

  it('refuses a missing or unrelated record, a missing commit and a commit off this branch', () => {
    expect(() => run(log, {})).toThrow(/record/i)
    expect(() => run(log, { 'map.md': 'Commits: abcdef12' })).toThrow(/record/i)
    expect(() => run(row('Junie', ''))).toThrow(/commit/i)
    expect(() => run(log, records, history.slice(1))).toThrow(/history/i)
    expect(() => run(log, records, [...history, first.padEnd(40, 'a')])).toThrow(/history/i)
    expect(() => run(row('Air', first, 'Record: docs/agent-tasks/missing.md'))).toThrow(/record/i)
    expect(() => run('')).toThrow()
  })

  it('copies every unfinished item in order and refuses a missing block', () => {
    const guide = readFileSync('JUDGES.md', 'utf8')
    const items = unfinished(guide)
    expect(items.length).toBeGreaterThan(0)
    expect(items).toEqual(guide.split('<!-- not-there-yet:start -->')[1]!.split('<!-- not-there-yet:end -->')[0]!
      .split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2).replaceAll('**', '')))
    expect(() => unfinished(guide.replace('not-there-yet:end', 'missing'))).toThrow()
  })
})
