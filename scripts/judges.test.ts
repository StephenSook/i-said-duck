import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judgeGuide, judgeTasks, unfinished } from './judges.ts'

const first = 'abcdef1'
const second = 'bcd2345'
const row = (tool: string, commit: string, change = 'Fixed the label.') =>
  `| 2030-01-02 | Label the map | ${tool} | Codex | ${change} | ${commit} is the first version |`
const log = [row('Outside Air', ''), row('Air, from the command line', first), row('Junie', second)].join('\n')
const records = { 'map.md': `Commits: ${first}\nAfter the agent: its version was ${second}.` }
const showcase = [first, second].map(id =>
  `| Add labels | Tool | [${id}](https://github.com/StephenSook/i-said-duck/commit/${id}) | Map | Code | Test |`).join('\n')
const run = (source = log, files: Record<string, string> = records) => judgeTasks(source, files, showcase)

describe('the judge guide', () => {
  it('reads the log of today, and uses no word that a product page may not have', () => {
    const guide = judgeGuide()
    expect(guide.tasks.length).toBeGreaterThanOrEqual(14)
    expect(guide.total).toBeGreaterThan(guide.tasks.length)
    expect(JSON.stringify(guide)).not.toMatch(/\b(heard|landed|proved|scouting tool|wrong)\b/i)
  })

  it('counts every task but only lists Air and Junie, including two tasks in one record', () => {
    const { tasks, total, dates } = run()
    expect(total).toBe(3)
    expect(dates).toEqual(['2030-01-02'])
    expect(tasks.map(t => t.tool)).toEqual(['Air', 'Junie'])
    expect(tasks[0]).toMatchObject({ ask: 'Add labels', result: 'Label the map', change: 'Fixed the label.', record: 'map.md', commit: first })
  })

  it('refuses a missing or unrelated record and a missing commit', () => {
    expect(() => run(log, {})).toThrow(/record/i)
    expect(() => run(log, { 'map.md': 'Commits: abcdef12' })).toThrow(/record/i)
    expect(() => run(row('Junie', ''))).toThrow(/commit/i)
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
