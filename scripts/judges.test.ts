import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLANTS } from '../server/plants/list.ts'
import { judgeGuide, judgeTasks, unfinished } from './judges.ts'

const { address } = JSON.parse(readFileSync('web/site.json', 'utf8'))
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
  it('distinguishes the privacy table from the full run', () => {
    const table = readFileSync('server/plants/README.md', 'utf8')
    const ids = [...table.matchAll(/^([A-Z]+\d+) \| /gm)].map(match => match[1])
    expect(ids).toHaveLength(30)
    expect(PLANTS.slice(0, ids.length).map(plant => plant.id)).toEqual(ids)
    const page = readFileSync('AI_SHOWCASE.md', 'utf8')
    expect(page).toContain(`first ${ids.length} planted privacy faults`)
    expect(page).toContain(`\`pnpm leaks:plant\` runs all ${PLANTS.length} planted faults`)
  })

  it('gives the setup for a new clone', () => {
    const readme = readFileSync('README.md', 'utf8')
    expect.soft(readme).toContain('Node 22.x (22.22 or later), 24.x or 26 and up')
    expect.soft(readme).toMatch(/gitleaks.*git config core\.hooksPath \.githooks/s)
    for (const file of ['README.md', 'JUDGES.md', 'AI_SHOWCASE.md']) {
      const text = readFileSync(file, 'utf8')
      expect.soft(text.includes('`pnpm check` needs `python3`'), file).toBe(true)
      expect.soft(/pnpm exec playwright install chromium.*pnpm build && pnpm e2e/s.test(text), file).toBe(true)
    }
  })

  it('links the habit map from all three pages and puts the live site under the title', () => {
    for (const file of ['README.md', 'JUDGES.md', 'AI_SHOWCASE.md']) {
      const text = readFileSync(file, 'utf8')
      expect.soft(text.includes('](' + address + '/habits)'), file).toBe(true)
      if (file === 'README.md') expect(text.split('\n\n')[1]).toContain('](' + address + ')')
    }
  })

  it('pairs the box results before setup and puts playback before drawing', () => {
    const readme = readFileSync('README.md', 'utf8')
    const intro = readme.split('## Run it')[0]!
    expect(intro.split('![')[0]).toMatch(/VALORANT coach.*arrows.*goal/s)
    expect(intro).toMatch(/both-rounds\.png.*Five plans both times.*Nobody clears.*Seat 2 clears it in the second/s)
    // Four doors: the site, the habit map, the full round and the AI story. More than that and nobody picks one.
    expect(readme.match(/(?<!!)\[[^\]]+\]\(/g)?.length).toBeLessThanOrEqual(4)
    const guide = readFileSync('JUDGES.md', 'utf8')
    const start = guide.split('## Start here')[1]!.split('\n## ')[0]!
    expect(start).toMatch(/Play the example.*Draw what you would do.*Copy for team chat.*substitute/s)
    expect(guide).toMatch(/JetBrains tools\?.*\/coach.*pnpm e2e:live/)
  })

  it('puts the check and limits before a closed table that counts every category row', () => {
    const guide = readFileSync('JUDGES.md', 'utf8')
    const [open, table] = guide.trim().split('<details>')
    expect(open).toMatch(/About 14 seconds.*The judging criteria.*secrecy\.test\.ts.*What is not there yet.*What we do not claim.*24 of 30/s)
    expect(open!.match(/^\d+\. /gm)).toHaveLength(3)
    expect(table).toMatch(/<summary>.*<\/summary>.*<\/details>$/s)
    const rows = table!.split('\n').filter(line => line.startsWith('"'))
    const counts = ['Works', 'Partly', 'Not done'].map(label => rows.filter(line => line.includes('| ' + label + '.')).length)
    expect(rows).toHaveLength(12)
    for (const row of rows) {
      if (row.includes('| Not done.')) expect(row).not.toContain('](')
      else expect(row).toContain('](' + address + '/habits')
    }
    expect(counts.reduce((sum, n) => sum + n)).toBe(rows.length)
    expect(table!.split('</summary>')[0]).toContain(`${counts[0]} work, ${counts[1]} partly work, ${counts[2]} not done`)
    expect(guide.trim().split(/\s+/).length).toBeLessThanOrEqual(850)
  })

  it('keeps the live room and the missed target visible when the task table is closed', () => {
    const page = readFileSync('AI_SHOWCASE.md', 'utf8')
    const open = page.replace(/<details>.*?<\/details>/gs, '')
    expect(page).toContain('| What we asked for |')
    expect(page).toContain('A test that could not fail')
    expect(open).toContain('pnpm e2e:live')
    expect(open).toContain('Our bar was 26, so it missed.')
    expect(open).not.toContain('| What we asked for |')
    expect(open).not.toContain('A test that could not fail')
    const { tasks } = judgeGuide()
    expect(open).toContain(`${tasks.length} tasks`)
    expect(open).toContain('Most work ran outside JetBrains tools')
    expect(open).toContain('The marker was an AI agent')
    expect(open).toMatch(/bad room link.*swip/s)
    // The task table grows with every task, and it is closed. The sentences may not grow.
    const sentences = page.split('\n').filter(line => !line.startsWith('|')).join('\n')
    expect(sentences.trim().split(/\s+/).length).toBeLessThanOrEqual(935)
  })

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
