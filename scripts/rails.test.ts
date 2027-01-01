import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findings } from '../server/plants/findings.ts'
import { EXPECTED, faultsIn, joinParts } from './check_jobs.ts'
import { GRADLE, holdsLiveRound, isGradle, roomRounds, scanText } from './leak_scan.ts'

// Plants are put together here, so this file never holds one whole.
const ID = ['27', '000', '01'].join('')
const TIME = ['2030-01-10', '18:22'].join('T')
const LIBRARY = String(2 ** 22)
const FIELD = ['series', 'Id'].join('')
const node = (script: string, args: string[], env = {}) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } })

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'duck-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('leak_scan_catches_plant', () => {
  const clean = readFileSync('contracts/fixtures/server/view-revealed.json', 'utf8')
  it('an example file is clean until something is planted in it', () => {
    expect(scanText('a.json', clean)).toEqual([])
    for (const [plant, rule] of [
      [`"match": "${ID}"`, 'seven-digit id'], [`"sealedAt": "${TIME}"`, 'exact time'], [`"${FIELD}": "M1"`, 'raw field name'], ['"madeUp": false', 'answers not marked made up'],
    ] as const) expect(scanText('a.json', `${clean}\n${plant}`).map((f) => f.rule), plant).toEqual([rule])
  })
  it('punctuation beside an id does not hide it, and a long decimal is not an id', () => {
    for (const text of [`see ${ID}.`, `m-${ID}`, `(${ID}-2)`]) expect(scanText('a.md', text), text).toHaveLength(1)
    expect(scanText('a.md', `0.${ID} and ${ID}.5`)).toEqual([])
  })
  it('data code may name a column, but may not hold an id, and a data file may do neither', () => {
    expect(scanText('data-build/habits.py', `row["${FIELD}"]`)).toEqual([])
    expect(scanText('data-build/habits.py', `row["${FIELD}"] == ${ID}`).map((f) => f.rule)).toEqual(['seven-digit id'])
    for (const file of ['data-build/out.json', 'server/src/a.ts', 'content/a.py']) expect(scanText(file, `"${FIELD}"`), file).toHaveLength(1)
  })
  it('a built file may hold a library number, but not an id beside it', () => {
    const allowed = new Set([LIBRARY])
    expect(scanText('a.js', `e|${LIBRARY}`, [], allowed)).toEqual([])
    expect(scanText('a.js', `e|${LIBRARY},m="${ID}"`, [], allowed)).toHaveLength(1)
  })
  it('a key of a room or a session is caught whatever file it lies in, and code that only names it is not', () => {
    const key = 'k'.repeat(22)
    for (const text of [`{"coachToken":"${key}"}`, `{"seatCodes": ["${key}"]}`, `deleteKey:"${key}"`, `"{\\"visitorToken\\":\\"${key}\\"}"`])
      expect(scanText('a.js', text).map((f) => f.rule), text).toEqual(['room or session key'])
    for (const text of ['coachToken: keys.coach', '{seatCodes:e,screenCode:t}', `{"id":"${key}"}`]) expect(scanText('a.js', text), text).toEqual([])
  })
  it('a live round is found under another name, and a round that shares some places is not one', () => {
    const { scene } = (JSON.parse(readFileSync('server/rounds/made-up.json', 'utf8')) as { scenes: { scene: { id: string; players: { x: number; y: number }[] } }[] }).scenes[0]!
    const renamed = { ...scene, id: 'next' }
    expect(holdsLiveRound(JSON.stringify(renamed), roomRounds())).toBe(true)
    expect(holdsLiveRound(renamed.players.map(({ x, y }) => `{x:${x},y:${y}}`).join(), roomRounds())).toBe(true)
    expect(holdsLiveRound(JSON.stringify({ ...renamed, players: scene.players.slice(1) }), roomRounds())).toBe(false)
  })
  it('the command turns red on a plant, green without it, and never prints the id', () => {
    mkdirSync(join(dir, 'site'))
    const file = join(dir, 'site', 'round.json')
    writeFileSync(file, clean)
    expect(node('scripts/leak_scan.ts', [join(dir, 'site')]).status).toBe(0)
    writeFileSync(file, clean.replace('"M1"', `"${ID}"`))
    const red = node('scripts/leak_scan.ts', [join(dir, 'site')])
    expect(red.status).toBe(1)
    expect(red.stdout).toContain('seven-digit id')
    expect(red.stdout).not.toContain(ID)
  })
  it('the repo scan catches an untracked file beside a clean tracked file', () => {
    const scan = () => spawnSync(process.execPath, [join(process.cwd(), 'scripts/leak_scan.ts'), '--repo'], { cwd: dir, encoding: 'utf8' })
    execFileSync('git', ['init', '-q'], { cwd: dir })
    expect(scan().status).toBe(1)
    writeFileSync(join(dir, 'sample.json'), clean)
    execFileSync('git', ['add', 'sample.json'], { cwd: dir })
    const green = scan()
    expect(green.status).toBe(0)
    expect(green.stdout).toContain('repo: 1 files read')
    writeFileSync(join(dir, 'extra.json'), JSON.stringify({ madeUp: true, value: ID }))
    const red = scan()
    expect(red.status).toBe(1)
    expect(red.stdout).toContain('extra.json:1 seven-digit id')
    expect(red.stdout).not.toContain(ID)
  })
  it('each saved reply folder needs data, even beside a clean site', () => {
    const site = join(dir, 'site')
    const replies = join(dir, 'replies')
    mkdirSync(site)
    mkdirSync(replies)
    writeFileSync(join(site, 'index.html'), '<p>Made up</p>')
    const scan = () => node('scripts/leak_scan.ts', [site, replies])
    expect(scan().status).toBe(1)
    const file = join(replies, 'revealed.json')
    writeFileSync(file, clean)
    const green = scan()
    expect(green.status).toBe(0)
    expect(green.stdout).toContain('replies: 1 files read')
    writeFileSync(file, JSON.stringify({ madeUp: true, reply: { ...JSON.parse(clean), value: ID } }))
    const red = scan()
    expect(red.status).toBe(1)
    expect(red.stdout).toContain('revealed.json:1 seven-digit id')
    expect(red.stdout).not.toContain(ID)
    writeFileSync(file, '')
    expect(scan().status).toBe(1)
  })
  it('one packed file is allowed: the exact starter that Gradle publishes, in its own place', () => {
    const jar = readFileSync(GRADLE.file)
    expect(isGradle(GRADLE.file, jar)).toBe(true)
    expect(isGradle(GRADLE.file, Buffer.concat([jar, Buffer.from('x')]))).toBe(false)
    expect(isGradle('apps/android/other.jar', jar)).toBe(false)
    mkdirSync(join(dir, 'site'))
    writeFileSync(join(dir, 'site', 'a.txt'), 'words')
    writeFileSync(join(dir, 'site', 'gradle-wrapper.jar'), jar)
    expect(node('scripts/leak_scan.ts', [join(dir, 'site')]).stdout).toContain('packed file this scan cannot open')
  })
  it('a live room round in the built site is caught', () => {
    mkdirSync(join(dir, 'site'))
    writeFileSync(join(dir, 'site', 'a.js'), 'const id="pond-room-1"')
    expect(node('scripts/leak_scan.ts', [join(dir, 'site')]).stdout).toContain('a live room round in a public file')
  })
  it('a name from the private list is caught, and is not printed', () => {
    writeFileSync(join(dir, 'names.txt'), 'Zork Example\nQuillfeather\n')
    mkdirSync(join(dir, 'site'))
    writeFileSync(join(dir, 'site', 'a.md'), 'then QUILLFEATHER went left')
    const red = node('scripts/leak_scan.ts', [join(dir, 'site'), '--names', join(dir, 'names.txt')])
    expect(red.status).toBe(1)
    expect(red.stdout).toContain('a.md:1 real name')
    expect(red.stdout.toLowerCase()).not.toContain('quillfeather')
    writeFileSync(join(dir, 'site', 'a.md'), 'then somebody went left')
    expect(node('scripts/leak_scan.ts', [join(dir, 'site'), '--names', join(dir, 'names.txt')]).status).toBe(0)
  })
  it('a two-letter name is checked, and a name or id in a file name is caught but not printed', () => {
    writeFileSync(join(dir, 'names.txt'), 'Bo\nQuillfeather\n')
    mkdirSync(join(dir, 'site'))
    writeFileSync(join(dir, 'site', 'a.md'), 'then Bo went left')
    writeFileSync(join(dir, 'site', `quillfeather_${ID}.md`), 'nothing here')
    const red = node('scripts/leak_scan.ts', [join(dir, 'site'), '--names', join(dir, 'names.txt')])
    expect(red.stdout).toContain('a.md:1 real name')
    expect(red.stdout).toContain('real name in the file name')
    expect(red.stdout).toContain('seven-digit id in the file name')
    expect(red.stdout.toLowerCase()).not.toMatch(new RegExp(`quillfeather|${ID}`))
  })
  it('a names file inside the repo is refused, whatever it is called', () => {
    const inside = '..names.test.tmp'
    writeFileSync(inside, 'Quillfeather\n')
    try { expect(node('scripts/leak_scan.ts', ['contracts', '--names', inside]).stdout).toContain('must stay outside') } finally { rmSync(inside) }
  })
  it('reading nothing is a failure, not a pass', () => {
    expect(node('scripts/leak_scan.ts', [dir]).status).toBe(1)
    expect(node('scripts/leak_scan.ts', [join(dir, 'gone')]).status).toBe(1)
    expect(node('scripts/leak_scan.ts', [dir, '--names', join(dir, 'gone.txt')]).status).toBe(1)
  })
})

describe('the job count', () => {
  const all = Object.fromEntries(EXPECTED.map((job) => [job, 'success']))
  it('passes only when every job ran and passed', () => {
    expect(faultsIn(all)).toEqual([])
    expect(faultsIn({ ...all, history: 'skipped' })).toEqual(['history ended as skipped'])
    const { check: _, ...fewer } = all
    expect(faultsIn(fewer)).toEqual(['check did not run'])
    expect(faultsIn({})).toHaveLength(EXPECTED.length)
  })
  // The parts come from the workflow itself, so a new split cannot go unwatched.
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
  const split = ci.match(/part: \[([\d, ]+)\]/)![1]!.split(', ')
  const walks = ci.match(/walk: \[([\w, -]+)\]/)![1]!.split(', ')
  const parts = [...split.map(n => `browser (${n})`), 'look (laptop)', 'look (phone)', 'look (small-phone)', ...walks.map(n => `robot (${n})`)]
  const names = ['check', 'attack', 'browsers', 'history', 'python', 'spec', 'android', 'ios', 'rust', 'bridges', ...parts]
  const jobs = (omit: string[] = [], failed = '', result = 'failure') =>
    joinParts(names.filter(n => !omit.includes(n)).map(n => [n, n === failed ? result : 'success']))

  it('a split job passes only when every part did', () => {
    expect(jobs()).toEqual(all)
    expect(jobs([], 'browser (2)')).toEqual({ ...all, browser: 'failure' })
    expect(jobs([], 'look (phone)', '')).toEqual({ ...all, look: '' })
  })
  it.each(parts)('names missing %s even when its siblings passed', (part) => {
    expect(faultsIn(jobs([part]))).toEqual([part + ' did not run'])
  })
  it('the browser tests are cut in as many parts as there are jobs', () => {
    expect(split.length).toBeGreaterThan(1)
    expect(ci).toContain(`--shard=\${{ matrix.part }}/${split.length}`)
    expect(ci).toContain(`if: matrix.part == ${split.length}`)
    // What the parts leave out has a step of its own.
    const out = [...ci.matchAll(/--grep-invert (\S+)/g)].map(m => m[1])
    expect(out).toEqual(['film/film.spec.ts'])
    // A part that does not exist would never run it.
    for (const file of out) expect(split).toContain(ci.match(new RegExp(`matrix\\.part == (\\d+)\\n +run: pnpm e2e ${file}\\n`))?.[1])
  })
  it('the robot walks every part it knows', () => {
    const run = readFileSync('web/e2e/robot/run.ts', 'utf8').match(/const parts = \[(.+)\]/)![1]!
    expect(walks).toEqual(run.split(', ').map(n => n.replaceAll("'", '')))
    expect(ci).toContain('--part=${{ matrix.walk }}')
  })
  it('one success in each matrix leaves the other parts missing', () => {
    const missing = parts.filter(part => !['browser (1)', 'look (laptop)', 'robot (laptop)'].includes(part))
    expect(faultsIn(jobs(missing))).toEqual(missing.map(part => part + ' did not run'))
  })
  it('ci.yml waits for the same jobs', () => {
    const yml = readFileSync('.github/workflows/ci.yml', 'utf8')
    expect(yml).toContain(`needs: [${EXPECTED.join(', ')}]`)
    for (const job of EXPECTED) expect(yml).toMatch(new RegExp(`^ {2}${job}:$`, 'm'))
  })
  it('the command fails on an empty list', () => expect(node('scripts/check_jobs.ts', [], { NEEDS: '' }).status).toBe(1))
})

it('runs test routing as part of pnpm check', () => {
  const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts
  expect(scripts['check:test-routes']).toBe('node --import tsx scripts/check_test_routes.ts')
  expect(scripts.check).toContain('/^check:(?!test$)/')
})

it('only a named finding counts as a caught leak, never a crash or a slow test', () => {
  const report = (...tests: [name: string, message: string][]) => JSON.stringify({ testResults: [{ status: 'failed', assertionResults: tests.map(([fullName, m]) => ({ fullName, status: 'failed', failureMessages: [m] })) }] })
  const slow: [string, string] = ['slow', 'Error: Test timed out in 30000ms.']
  expect(findings('server tests', '', report(['secret', 'AssertionError: expected'], slow))).toEqual(['secret'])
  for (const broken of [null, report(), report(slow), JSON.stringify({ testResults: [] })]) expect(findings('server tests', 'worker crashed', broken)).toEqual([])
  expect(findings('leak scan', 'a.json:1 room round\nleak scan: 1 found', null)).toHaveLength(1)
  expect(findings('lint', '1:1  error  message  no-restricted-imports', null)).toHaveLength(1)
  for (const check of ['leak scan', 'lint']) expect(findings(check, 'node:fs:1236 Error: EPERM', null)).toEqual([])
})

it('the word check reads product pages on every computer', () => {
  mkdirSync(join(dir, 'web', 'src'), { recursive: true })
  // A push hook sets GIT_DIR, and then `git init` here would change the settings of the real repo.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
  spawnSync('git', ['init', '-q'], { cwd: dir, env }) // the check reads git's own list of files
  const run = () => spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), join(process.cwd(), 'scripts/check_words.ts')], { encoding: 'utf8', cwd: dir, env })
  for (let i = 0; i < 10; i++) writeFileSync(join(dir, 'web', 'src', `${i}.ts`), 'export {}\n')
  expect(run().status).toBe(0)
  writeFileSync(join(dir, 'web', 'src', 'plant.ts'), `const a = 'it was ${'was' + 'ted'}'\n`)
  expect(run().stdout).toContain('web/src/plant.ts:1 claims too much')
}, process.platform === 'win32' ? 60_000 : 30_000) // it starts other programs, and that is slow on Windows
