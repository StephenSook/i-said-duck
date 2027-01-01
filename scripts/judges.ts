import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import fixture from '../content/made-up/habits.json' with { type: 'json' }
import season from '../content/made-up/season/habits.json' with { type: 'json' }
import { countHeld } from '../web/src/habits/held.ts'
import { testTable } from './test_table.ts'

export function unfinished(guide: string) {
  const block = /<!-- not-there-yet:start -->([\s\S]*?)<!-- not-there-yet:end -->/.exec(guide)?.[1]
  const items = block?.split(/\r?\n/).filter(line => line.startsWith('- ')).map(line => line.slice(2).replaceAll('**', ''))
  if (!items?.length) throw Error('JUDGES.md needs the list of unfinished work')
  return items
}

// Keep the fix. The linked record has the full test run and review notes.
function followUp(notes: string) {
  const text = notes.split('Record:')[0]!.replaceAll('`', '').replace('the wrong one', 'the file that failed').trim()
  const sentences = text.split(/(?<=\.) +/)
  const fixes = sentences.filter(line => !/^(?:No person has|The (?:agent's )?sandbox|Added build-time|One person can|"How it works" says)/.test(line))
  return (fixes.join(' ') || text)
    .replace('ran them after it, ', '')
    .replace('ran them after', 'ran the tests')
    .replace('ran it after', 'ran the build')
}

export function judgeTasks(log: string, records: Record<string, string>, showcase: string) {
  const rows = log.split(/\r?\n/).filter(line => /^\|\s*\d{4}-/.test(line))
  const dates = new Set<string>()
  const tasks = []
  for (const row of rows) {
    const [, date, result, source, , notes, version] = row.split('|').map(cell => cell.trim())
    if (!date || !source || !result) throw Error('Incomplete task in JETBRAINS-LOG.md')
    dates.add(date)
    const tool = /^(?:JetBrains )?(Air|Junie)\b/.exec(source)?.[1]
    if (!tool) continue
    const commit = /^[a-f0-9]{7,40}\b/.exec(version ?? '')?.[0]
    if (!commit) throw Error(`Missing commit for ${result}`)

    // One record covers two Air tasks. Another names the web commit only in its follow-up.
    const named = notes?.match(/Record: docs\/agent-tasks\/([\w.-]+\.md)/)?.[1]
    const matches = Object.keys(records).filter(file => (!named || file === named) &&
      records[file]!.match(/\b[a-f0-9]{7,40}\b/g)?.includes(commit))
    const [record] = matches
    if (!record || matches.length !== 1) throw Error(`Expected one task record for ${commit}`)
    const summary = showcase.split('\n').find(line => line.startsWith('|') && line.includes('/commit/' + commit + ')'))
    const ask = summary?.split('|')[1]?.trim()
    const change = followUp(notes ?? '')
    if (!ask || !change) throw Error(`Missing request or follow-up for ${commit}`)
    tasks.push({ date, tool, ask, result, change, commit, record })
  }
  if (!tasks.length) throw Error('No Air or Junie tasks found in JETBRAINS-LOG.md')
  return { tasks, total: rows.length, dates: [...dates].sort() }
}

const root = resolve(import.meta.dirname, '..')
const read = (file: string) => readFileSync(join(root, file), 'utf8')

export function publicTests() {
  const example = fixture.madeUp && season.madeUp ? countHeld([...fixture.habits, ...season.habits]) : undefined
  return testTable(JSON.parse(read('docs/facts.json')), example)
}

if (process.argv[1] === import.meta.filename && process.argv.includes('--tests')) {
  const { headings, rows } = publicTests()
  console.log([headings, ...rows].map(row => row.join(' | ')).join('\n'))
}

export function withTaskCounts(guide: string, count: number) {
  const sentence = /\d+ tasks in (?=\[Air or Junie\])/
  if (!sentence.test(guide)) throw new Error('JUDGES.md has no "N tasks in [Air or Junie]". Its count would go stale.')
  return guide.replace(sentence, `${count} tasks in `)
}

export function judgeGuide(logText = read('docs/JETBRAINS-LOG.md')) {
  const records = Object.fromEntries(readdirSync(join(root, 'docs/agent-tasks')).filter(file => file.endsWith('.md'))
    .map(file => [file, read('docs/agent-tasks/' + file)]))
  const log = judgeTasks(logText, records, read('AI_SHOWCASE.md'))
  return { ...log, missing: unfinished(read('JUDGES.md')) }
}

if (process.argv[1] === import.meta.filename && process.argv.includes('--write')) {
  const { tasks } = judgeGuide()
  writeFileSync(join(root, 'JUDGES.md'), withTaskCounts(read('JUDGES.md'), tasks.length))
}
