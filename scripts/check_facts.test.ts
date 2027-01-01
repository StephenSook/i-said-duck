import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { check, here, numbers, readerFaults, type Facts, type Repo } from './check_facts.ts'
import { guessLine, readerReport } from './count_reader.ts'

const long = 'Plain words that say nothing we would have to back up. '.repeat(5)
const files = (): Record<string, string> => ({
  'package.json': '{"scripts":{"spec":"x"}}',
  'docs/METHOD.md': '**24 agree out of 30. We wanted 26.**',
  'docs/agent-tasks/a.md': 'Tool: Codex Cloud\nCommits: 459ffc41e4',
  'a.test.ts': "it('nothing leaks', () => {})",
  'README.md': long,
  'AI_SHOWCASE.md': `${long} It agreed in 24 of 30 cases, fixed in \`459ffc41e4\`.`,
  'JUDGES.md': `# For judges\n<!-- not-there-yet:start -->\n- **The film**. Not there yet.\n<!-- not-there-yet:end -->\n## Start here\n[How](docs/METHOD.md)\n\n## More\n${long} Nothing leaks early. Run \`pnpm spec\`.`,
})
const facts = (): Facts => ({
  facts: [
    { id: 'score', kind: 'number', say: '24 of 30 cases', proof: [{ file: 'docs/METHOD.md', find: '24 agree out of 30' }] },
    { id: 'leak', kind: 'promise', say: 'Nothing leaks early', proof: [{ file: 'a.test.ts', test: 'nothing leaks', command: 'pnpm spec' }] },
  ],
  missing: [{ id: 'film', say: 'The film' }],
})
const repo = (f: Record<string, string>): Repo => ({
  read: (path) => f[path] ?? null,
  list: (path) => Object.keys(f).filter((k) => k.startsWith(`${path}/`)).map((k) => k.slice(path.length + 1)),
})
const run = (change: (f: Record<string, string>, l: Facts) => void = () => {}, final = false) => {
  const [f, l] = [files(), facts()]
  change(f, l)
  return check(l, repo(f), final).join('\n')
}

describe('the list of facts', () => {
  it('describes the scope of the list', () => {
    const { about } = JSON.parse(readFileSync('docs/facts.json', 'utf8'))
    expect(about).toContain('Selected claims')
  })

  it('matches both guesses in the reader count, facts and all four papers', () => {
    const output = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/count_reader.ts'], { encoding: 'utf8' })
    const [score, guesses] = output.trim().split('\n')
    expect(score).toContain('24 out of 30')
    expect(guesses).toBe('Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.')
    const { facts }: Facts = JSON.parse(readFileSync('docs/facts.json', 'utf8'))
    const fact = facts.find((entry) => entry.id === 'reader-guesses')
    expect(fact?.say).toBe(guesses)
    expect(fact?.proof).toContainEqual(expect.objectContaining({ command: 'pnpm reader:count' }))
    for (const paper of ['docs/METHOD.md', 'AI_SHOWCASE.md', 'JUDGES.md', 'README.md']) {
      expect(here.read(paper), paper).toContain(guesses)
    }
  })

  it('rejects each changed score, target, date and guess even where another copy still agrees', () => {
    const report = readerReport()
    expect(readerFaults(here.read, report)).toEqual([])
    for (const file of ['README.md', 'JUDGES.md', 'AI_SHOWCASE.md', 'docs/METHOD.md', 'docs/facts.json']) {
      const source = here.read(file)!
      for (const [from, to] of [
        [/24 (?:agree out )?of 30/, '25 of 30'], [/(?<=bar was |wanted )26\b/, '23'],
        [/scored on Dec 26, 2026/, 'scored on Dec 25, 2026'], [/6 of 30/, '7 of 30'], [/2\.1 of 30/, '3.1 of 30'],
      ] as const) {
        const changed = source.replace(from, to)
        expect(changed !== source, file + ' ' + from).toBe(true)
        const read = (path: string) => path === file ? changed : here.read(path)
        expect(readerFaults(read, report).join(' '), file + ' ' + from).toContain(file)
      }
    }
  })

  it('breaks a tuning tie with the lower score, not the sealed favourite', () => {
    const sure = { seats: [], usedAbility: [], plans: 1, unsure: false }
    const unsure = { ...sure, unsure: true }
    const other = { ...sure, plans: 2 }
    const line = guessLine([sure, unsure, sure, unsure, other], [other, other, other, sure, sure, unsure])
    expect(line).toContain('1 of 6')
    expect(line).toContain('1.8 of 6 on average')
    expect(line).toContain('tie, so we used the lower score')
  })

  it('is quiet when every claim has its proof', () => expect(run()).toBe(''))

  it.each([
    ['a false number', ' We tested it with 41 players.', 'the number 41 is not on the list'],
    ['a false number in words', ' Three coaches tried it.', 'the number Three is not on the list'],
    ['a zero in words', ' Zero coaches tried it.', 'the number Zero is not on the list'],
    ['a listed number with other words', ' It agreed in 24 of 30 matches.', 'the number 24 is not on the list'],
    ['a listed number inside a bigger one', ' It agreed in 124 of 30 cases.', 'the number 124 is not on the list'],
    ['a tool nobody listed', ' We used Junie.', 'names Junie'],
    ['a file that is not here', ' See `server/none.ts`.', 'names server/none.ts'],
    ['a link that leads nowhere', ' See [this](docs/none.md).', 'links to docs/none.md'],
    ['a command that is not here', ' Run `pnpm magic`.', 'there is no command pnpm magic'],
    ['a commit in no record', ' Fixed in `abcdef1234`.', 'commit abcdef1234 is in no agent record'],
    ['words nobody listed as a quote', ' They ask for "a tool that wins every match".', 'which is not on the list'],
  ])('stops %s on any page', (_, text, why) => {
    for (const page of ['README.md', 'JUDGES.md', 'AI_SHOWCASE.md']) expect(run((f) => { f[page] += text })).toContain(`${page}: ${why.startsWith('which') ? 'quotes' : why}`)
  })

  it('stops a proof that went away', () => {
    expect(run((f) => { delete f['docs/METHOD.md'] })).toContain('docs/METHOD.md is missing or empty')
    expect(run((f) => { f['docs/METHOD.md'] = '25 agree out of 30.' })).toContain('does not say "24 agree out of 30"')
    expect(run((f) => { f['a.test.ts'] = "it('something else', () => {})" })).toContain('has no test "nothing leaks"')
    expect(run((f) => { f['package.json'] = '{}' })).toContain('there is no command pnpm spec')
    expect(run((_, l) => { l.facts[0]!.proof = [] })).toContain('has no proof')
  })

  it('stops a number that its own proof does not hold', () => {
    expect(run((f, l) => { l.facts[0]!.say = '26 of 30 cases'; f['AI_SHOWCASE.md'] = `${long} 26 of 30 cases` })).toContain('score: the number 26 is not in its proof')
  })

  it('counts lines again, so an old count goes red', () => {
    const count = (l: Facts) => l.facts.push({ id: 'records', kind: 'number', say: 'one record by an agent', proof: [{ file: 'docs/agent-tasks', named: 'a', lines: '^Tool: Codex', is: 1 }] })
    expect(run((f, l) => { count(l); f['README.md'] += ' one record by an agent' })).toBe('')
    expect(run((f, l) => { count(l); f['README.md'] += ' one record by an agent'; f['docs/agent-tasks/b.md'] = 'Tool: Codex' })).toBe('')
    expect(run((f, l) => { count(l); f['README.md'] += ' one record by an agent'; f['docs/agent-tasks/a2.md'] = 'Tool: Codex' })).toContain('we say 1, but 2 lines')
  })

  it('stops a bare number, a claim no page makes and an id used more than once', () => {
    expect(run((_, l) => { l.facts[0]!.say = '30' })).toContain('is a bare number')
    expect(run((f) => { f['AI_SHOWCASE.md'] = long })).toContain('no page says "24 of 30 cases"')
    expect(run((_, l) => { l.facts.push(l.facts[0]!) })).toContain('used more than once')
  })

  it('stops an empty page and a seventh link', () => {
    expect(run((f) => { f['README.md'] = '' })).toContain('README.md is missing or nearly empty')
    expect(run((f) => { f['JUDGES.md'] = f['JUDGES.md']!.replace('[How](docs/METHOD.md)', '[How](docs/METHOD.md) '.repeat(7)) })).toContain('has 7 links')
  })

  it('reads numbers in figures and in words, and leaves names alone', () => {
    expect(numbers('Cloud9, 32,906 made-up cases, seven runs and v1.7.4 of e2e')).toEqual(['32906', '7'])
  })
})

describe('things that are not there yet', () => {
  it('must be the same on the page and on the list', () => {
    expect(run((_, l) => { l.missing.push({ id: 'site', say: 'The public site' }) })).toContain('"The public site" is not there yet, and the page does not say so')
    expect(run((_, l) => { l.missing = [] })).toContain('"The film" is marked as not there yet, but not in facts.json')
    expect(run((f) => { f['JUDGES.md'] = f['JUDGES.md']!.replace('<!-- not-there-yet:start -->', '') })).toContain('is gone, but the list still has them')
  })

  it('and our own score cannot be lent to another sentence', () => {
    const real = JSON.parse(readFileSync('docs/facts.json', 'utf8')) as Facts
    const lent = ' In tests with people, 24 of 30 coaches agreed, we wanted 26, and 24 of 30 cases were theirs.'
    const faults = check(real, { ...here, read: (path) => (path === 'JUDGES.md' ? `${here.read(path)}${lent}` : here.read(path)) }).join('\n')
    for (const n of ['24', '30', '26']) expect(faults).toContain(`JUDGES.md: the number ${n} is not on the list`)
  })

  it('stop the final check', () => {
    expect(run(undefined, true)).toContain('final: The film is still not there')
    const emptied = run((f, l) => { l.missing = []; f['JUDGES.md'] = f['JUDGES.md']!.replace(/<!--[\s\S]*end -->/, '') }, true)
    expect(emptied).toContain('no link for the site')
    expect(emptied).toContain('no link for the film')
  })

  it('let the final check through once the links are real', () => {
    expect(run((f, l) => {
      l.missing = []
      f['JUDGES.md'] = f['JUDGES.md']!.replace(/<!--[\s\S]*end -->/, '')
      for (const id of ['site', 'film']) {
        l.facts.push({ id, kind: 'link', say: `https://${id}.example`, proof: [{ url: `https://${id}.example`, read: '2027-01-10' }] })
        f['README.md'] += ` https://${id}.example`
      }
    }, true)).toBe('')
  })
})
