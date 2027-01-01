import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { names as stems, readSeason } from '../web/src/source/read.ts'
import { pondClips as movie, soloFiles } from '../web/src/habits/testing.ts'
import type { Documents } from '../web/src/source/fields.ts'
import type { RoundsFile } from '../contracts/src/parse.ts'
import * as scan from './leak_scan.ts'
import { DELETE } from './delete_everything.ts'
import { quote, type Database } from './match_db.ts'
import { checkedSeason } from './pack_season.ts'
import { partsOf, pushSeason } from './push_season.ts'

const names = ['world.json', 'places.json', 'scenes.json', 'habits.json', 'season/habits.json',
  'answers.json', 'weapons.json', 'tried.json', 'maps.json']
let root: string
let from: string
let to: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pack-season-'))
  from = join(root, 'input')
  to = join(root, 'v1')
  mkdirSync(join(from, 'season'), { recursive: true })
  rounds([undefined, undefined, 'go-around', 'go-around'])
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(root, { recursive: true, force: true })
})

function change(name: string, edit: (data: Record<string, unknown>) => unknown) {
  const path = join(from, name)
  writeFileSync(path, JSON.stringify(edit(JSON.parse(readFileSync(path, 'utf8')))))
}

// The sample has one arrow that wins every round, which match files may not have. Two rounds that trade jobs break it.
function asMatchFiles() {
  for (const name of names) change(name, data => JSON.parse(JSON.stringify(data).replaceAll('"madeUp":true', '"madeUp":false')))
  change('scenes.json', data => {
    for (const round of data as unknown as { scene: { id: string }; goal?: string }[]) {
      if (round.scene.id === 'pond-1') round.goal = 'go-around'
      if (round.scene.id === 'pond-3') round.goal = 'clear-with-ability'
    }
    return data
  })
}

function pack() {
  return spawnSync(process.execPath, ['--import', 'tsx', 'scripts/pack_season.ts', '--from', from, '--to', to],
    { encoding: 'utf8' })
}

function rounds(goals: Documents['scenes'][number]['goal'][]) {
  const files = soloFiles(goals.length > 4)
  files.scenes.splice(goals.length)
  for (const [i, round] of files.scenes.entries()) round.goal = goals[i]
  for (const key of Object.keys(files.places.places))
    if (!files.scenes.some(r => r.scene.id === key)) delete files.places.places[key]
  if (goals.length < 4) delete files.season.secondHabit
  if (!goals.length) files.season.permissions = { roundPairs: false, singleRounds: true, dates: true, opponents: true }
  for (const [key, stem] of Object.entries(stems))
    writeFileSync(join(from, stem + '.json'), JSON.stringify(files[key as keyof typeof files]))
}

test('pack and every push mode stop before writing when all four old rounds default to clearing', () => {
  rounds(Array(4).fill(undefined))
  const result = pack()
  expect.soft(result.status).toBe(1)
  expect.soft(result.stderr.trim()).toBe('Always clearing wins 4 of 4 rounds.')
  expect.soft(readdirSync(root)).toEqual(['input'])
  for (const mode of ['--dry-run', '--send', '--local']) {
    const { db } = fakeDb()
    const say = vi.fn()
    expect.soft(pushSeason(['--from', from, mode], { db, say })).toBe(1)
    expect.soft(db).not.toHaveBeenCalled()
    expect.soft(say.mock.calls.at(-1)).toEqual(['Always clearing wins 4 of 4 rounds.'])
  }
})

test('a single winning arrow stops even a pair before packing', () => {
  rounds([undefined, undefined])
  expect(() => checkedSeason(from, 'v1')).toThrow(/one arrow.*pond-1, pond-2/i)
})

test.each([0, 2])('with %i solo rounds and no shared winning arrow both commands warn and continue', n => {
  rounds(n ? [undefined, 'ignore'] : [])
  const result = pack()
  expect(result.status, result.stderr).toBe(0)
  const warning = 'Warning: Fewer than 3 solo rounds. Too few to check the mix.'
  expect.soft(result.stdout).toContain(warning)
  const say = vi.fn()
  const { db } = fakeDb()
  expect(pushSeason(['--from', to, '--dry-run'], { db, say })).toBe(0)
  expect(say).toHaveBeenCalledWith(warning)
  expect(say).toHaveBeenCalledWith(`Always clearing misses ${n / 2} of ${n} rounds.`)
  expect(db).not.toHaveBeenCalled()
})

test('exactly four wins in six across two maps passes, five fails', () => {
  rounds([undefined, undefined, 'clear-with-ability', 'clear-with-ability', 'ignore', 'go-around'])
  const result = pack()
  expect(result.status, result.stderr).toBe(0)
  const say = vi.fn()
  const { db } = fakeDb()
  expect(pushSeason(['--from', to, '--dry-run'], { db, say })).toBe(0)
  expect(say).toHaveBeenCalledWith('Always clearing misses 2 of 6 rounds.')
  expect(say).toHaveBeenCalledWith('Always going around misses 4 of 6 rounds.')
  rounds([undefined, undefined, undefined, undefined, undefined, 'ignore'])
  expect(() => checkedSeason(from, 'v1')).toThrow('Always clearing wins 5 of 6 rounds.')
})

test('going around also wins ignore rounds even when no goal label dominates', () => {
  rounds(['go-around', 'ignore', 'ignore', undefined])
  const say = vi.fn()
  const { db } = fakeDb()
  expect(pushSeason(['--from', from, '--dry-run'], { db, say })).toBe(1)
  expect(say).toHaveBeenCalledWith(expect.stringContaining('Always going around wins 3 of 4 rounds.'))
  expect(say).toHaveBeenCalledWith(expect.stringContaining('Always ignoring wins 3 of 4 rounds.'))
  expect(say).toHaveBeenCalledWith('Always going around misses 1 of 4 rounds.')
  expect(db).not.toHaveBeenCalled()
})

test('a missing detour cannot count as a miss or block a small pair', () => {
  for (const n of [4, 2]) {
    rounds(Array(n).fill('go-around'))
    change('scenes.json', data => {
      for (const round of Object.values(data)) Object.assign(round as object, { entryAt: 0.01 })
      return data
    })
    const say = vi.fn()
    const { db } = fakeDb()
    expect(pushSeason(['--from', from, '--dry-run'], { db, say })).toBe(n === 2 ? 0 : 1)
    expect(say).toHaveBeenCalledWith(`Always going around misses 0 of 0 scored rounds. Could not score ${n}.`)
    expect(db).not.toHaveBeenCalled()
  }
})

test('packs the sample and serves its exact bytes to the site reader', async () => {
  const result = pack()
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toBe('Packed 9 files.\n')
  for (const name of names) expect(readFileSync(join(to, name))).toEqual(readFileSync(join(from, name)))
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.stubGlobal('fetch', (url: URL) => new Response(readFileSync(join(to, url.pathname.slice('/solo/v1/'.length))), {
    headers: { 'Content-Type': 'application/json', 'X-Season-Version': 'v1' },
  }))
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 0, 15))
  const season = await readSeason('/solo/v1/', new AbortController()).finally(() => clock.mockRestore())
  expect(season.content.madeUp).toBe(true)
  expect(season.data.ownTeam).toBeDefined()
})

test.each([
  ['missing file', 'answers.json', () => rmSync(join(from, 'answers.json'))],
  ['a hidden field under a repeated key', 'world.json', () => {
    const file = join(from, 'world.json')
    const text = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
    writeFileSync(file, text.replace('"size":', '"si\\u007ae":{"extra":true},"size":'))
  }],
  ['mixed flags', 'maps.json', () => change('maps.json', data => ({ ...data, madeUp: false }))],
  ['impossible count', 'habits.json', () => change('habits.json', data => {
    const [first, ...rest] = data.habits as { early: { rounds: number; hits: number } }[]
    return { ...data, habits: [{ ...first, early: { ...first!.early, hits: first!.early.rounds + 1 } }, ...rest] }
  })],
  ['file too large', 'tried.json is too large', () => writeFileSync(join(from, 'tried.json'), readFileSync(join(from, 'tried.json'), 'utf8') + ' '.repeat(2_000_001))],
  ['wrong shape', 'places.json', () => change('places.json', data => data.places)],
  ['wrong version', 'world.json', () => { to = join(root, 'bad version') }],
  ['unknown ownTeam', 'do not agree with each other', () => change('season/habits.json', data => ({ ...data, ownTeam: 'Made-up missing team' }))],
  ['inside repo', 'world.json', () => {
    // Use an internally consistent set of fictional values with its flags switched for this test.
    asMatchFiles()
    to = join(process.cwd(), 'v1')
  }],
] as const)('refuses %s', (_reason, name, fault) => {
  fault()
  const result = pack()
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  expect(result.stderr).toContain(name)
  expect(result.stderr.trim().split('\n')).toHaveLength(1)
  expect(result.stderr).not.toContain('Made-up missing team')
  expect(readdirSync(root)).toEqual(['input'])
})

test('preserves an existing output folder', () => {
  mkdirSync(to)
  writeFileSync(join(to, 'old.txt'), 'madeUp: true')
  const result = pack()
  expect(result.status).toBe(1)
  expect(readdirSync(to)).toEqual(['old.txt'])
  expect(readFileSync(join(to, 'old.txt'), 'utf8')).toBe('madeUp: true')
})

const MADE_ROOMS = 'server/rounds/made-up.json'
/** A database that keeps what it is given, the way D1 does: a row that exists stops the whole upload. */
function fakeDb() {
  const files = new Map<string, string[]>()
  const settings = new Map<string, string>()
  const ready = new Map<string, number>()
  const sent: string[] = []
  const db = vi.fn<Database>((sql) => {
    if (/^SELECT count/.test(sql)) return [{ n: Number(ready.has(/version = '([^']+)'/.exec(sql)![1]!)) }]
    if (/^SELECT ready/.test(sql)) return [{ ready: ready.get(/version = '([^']+)'/.exec(sql)![1]!) }]
    if (/^SELECT name/.test(sql)) return [...files].map(([k, parts]) => ({ name: k.split(' ')[1], size: Buffer.byteLength(parts.join('')) }))
    sent.push(sql)
    for (const [, version] of sql.matchAll(/INSERT INTO match_versions \(version\) VALUES \('([^']+)'\)/g)) ready.set(version!, 0)
    for (const [, version] of sql.matchAll(/UPDATE match_versions SET ready = 1 WHERE version = '([^']+)'/g)) ready.set(version!, 1)
    for (const [, name, value] of sql.matchAll(/INSERT INTO settings \(name, value\) SELECT '([^']+)', '([^']+)' WHERE/g)) settings.set(name!, value!)
    for (const [, version, name, n, body] of sql.matchAll(/INSERT INTO match_files \(version, name, n, body\) SELECT '([^']+)', '([^']+)', (\d+), '((?:[^']|'')*)' WHERE EXISTS/g)) {
      const key = version + ' ' + name
      files.set(key, [...files.get(key) ?? [], body!.replaceAll("''", "'")])
      expect(files.get(key)!.length).toBe(Number(n) + 1)
    }
    return []
  })
  return { db, files, settings, ready, sent, text: (name: string) => files.get('input ' + name)?.join('') }
}
const small = (name: string) => JSON.stringify(JSON.parse(readFileSync(join(from, name), 'utf8')))

test('data:push lists the nine files, byte sizes and three miss counts without sending', () => {
  change('maps.json', d => ({ ...d, note: 'Made up: "café"' }))
  const command = JSON.parse(readFileSync('package.json', 'utf8')).scripts['data:push']
  expect(command).toBe('node --import tsx scripts/push_season.ts')
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/push_season.ts', '--dry-run', '--from', from], { encoding: 'utf8' })
  expect(result.status).toBe(0)
  expect(result.stderr).toBe('')
  expect(result.stdout.trim().split('\n').sort()).toEqual([
    'Always clearing misses 2 of 4 rounds.',
    'Always going around misses 2 of 4 rounds.',
    'Always ignoring misses 2 of 4 rounds.',
    ...names.map(name => 'input solo/' + name.replace('.json', '') + ' ' + Buffer.byteLength(small(name)) + ' bytes'),
    'No rooms file. Live rooms will use made-up rounds with this version.',
    'Dry run complete. Nothing was sent.',
  ].sort())
})

test('only the checked bytes reach the database, even if the files change', () => {
  const say = vi.fn()
  const { db, files, settings, ready, text } = fakeDb()
  expect(pushSeason(['--from', from, '--dry-run'], { say, db })).toBe(0)
  expect(db).not.toHaveBeenCalled()
  change('maps.json', d => ({ ...d, note: "Two maps' names, café" }))
  const expected = new Map(names.map(name => ['solo/' + name.replace('.json', ''), small(name)]))
  db.mockImplementationOnce(() => {
    for (const name of names) writeFileSync(join(from, name), '{}')
    return [{ n: 0 }]
  })
  expect(pushSeason(['--from', from, '--rooms', MADE_ROOMS, '--send'], { say, db })).toBe(0)
  for (const [name, body] of expected) expect(text(name), name).toBe(body)
  expect(files.size).toBe(names.length + 1)
  expect(JSON.parse(text('rooms')!)).toEqual(JSON.parse(readFileSync(MADE_ROOMS, 'utf8')))
  // The switch is not part of an upload.
  expect([...settings]).toEqual([['MATCH_VERSION', 'input']])
  expect([...ready]).toEqual([['input', 1]])
  expect(new Set(db.mock.calls.map(call => call[1]))).toEqual(new Set(['--remote']))
})

test('no SQL statement is over the limit of the database, and no letter is cut in two', () => {
  const text = "é'".repeat(60_000)
  const parts = partsOf(text)
  expect(parts.join('')).toBe(text)
  for (const part of parts) expect(Buffer.byteLength(quote(part))).toBeLessThan(99_000)
})

const badRooms = (edit: (file: RoundsFile) => unknown) => {
  const path = join(root, 'rooms.json')
  writeFileSync(path, JSON.stringify(edit(JSON.parse(readFileSync(MADE_ROOMS, 'utf8')))))
}
type Any = Record<string, unknown>
test.each([
  ['top', () => change('maps.json', d => ({ ...d, extra: 'hidden-value' }))],
  ['player', () => change('scenes.json', d => {
    Object.assign((d[0] as Documents['scenes'][number]).scene.players[0]!, { extra: 'hidden-value' })
    return d
  })],
  ['route point', () => change('places.json', d => {
    Object.assign((d.places as Documents['places']['places'])['pond-1']![0]!.routeFrom[1][0]!, { extra: 'hidden-value' })
    return d
  })],
  ['spare file', () => writeFileSync(join(from, 'season', 'hidden-value.json'), '{}')],
  ['recorded arrows', () => writeFileSync(join(from, 'recorded-answers.json'), '[]')],
  ['missing', () => rmSync(join(from, 'tried.json'))],
  ['different team', () => change('season/habits.json', d => ({ ...d, ownTeam: 'hidden-value' }))],
  ['leak in allowed text', () => change('maps.json', d => ({ ...d, note: 'hidden-value ' + String(2_700_001) }))],
  ['a time of day in allowed text', () => change('maps.json', d => ({ ...d, note: 'hidden-value at 19:42' }))],
  ['a player name in allowed text', () => change('maps.json', d => ({ ...d, note: 'Drawn after Madeup Playerone' }))],
  ['escaped room round', () => {
    const file = join(from, 'maps.json')
    change('maps.json', d => ({ ...d, note: 'pond-room-1' }))
    writeFileSync(file, readFileSync(file, 'utf8').replace('pond-room-1', 'pond-room-\\u0031'))
  }],
  ['rooms: unknown field named after a person', () => badRooms(f => ({ ...f, 'hidden-value': 1 }))],
  ['rooms: a player name field', () => badRooms(f => { Object.assign(f.scenes[0]!.scene.players[0]!, { name: 'hidden-value' }); return f })],
  ['rooms: a listed name', () => badRooms(f => { f.scenes[0]!.pickedBecause = 'Madeup Playerone stood here'; return f })],
  ['rooms: a series id', () => badRooms(f => { f.habits[0]!.boxes[0]!.match = String(2_700_001); return f })],
  ['rooms: a match that is not M1', () => badRooms(f => { f.habits[0]!.boxes[0]!.match = 'hidden-value'; return f })],
  ['rooms: an exact time in a date', () => badRooms(f => { f.habits[0]!.boxes[0]!.date = '2000-01-01T19:42:11Z'; return f })],
  ['rooms: a time of day in a reason', () => badRooms(f => { f.scenes[0]!.pickedBecause = 'hidden-value 19:42'; return f })],
  ['rooms: a habit of the public season', () => {
    const { id } = (JSON.parse(readFileSync(join(from, 'habits.json'), 'utf8')) as { habits: { id: string }[] }).habits[0]!
    badRooms(f => JSON.parse(JSON.stringify(f).replaceAll(f.habits[0]!.id, id)) as unknown)
  }],
  ['rooms: a solo round', () => badRooms(f => { (f.scenes[0] as unknown as Any).use = 'solo'; return f })],
  ['rooms: a round marked as real', () => badRooms(f => { f.scenes[0]!.scene.madeUp = false; return f })],
  ['rooms: a player off the map', () => badRooms(f => { f.scenes[0]!.scene.players[0]!.x = 2000; return f })],
  ['rooms: no pair', () => badRooms(f => { f.scenes[0]!.similarId = 'hidden-value'; return f })],
] as const)('every mode stops before the first send for %s', (_reason, fault) => {
  const say = vi.fn()
  const { db } = fakeDb()
  const rooms = join(root, 'rooms.json')
  const list = join(root, 'names.txt')
  copyFileSync(MADE_ROOMS, rooms)
  writeFileSync(list, 'Madeup Playerone\n')
  const args = ['--from', from, '--rooms', rooms, '--names', list]
  expect(pushSeason(['--dry-run', ...args], { say: vi.fn(), db })).toBe(0)
  fault()
  for (const mode of ['--dry-run', '--local', '--send']) {
    expect(pushSeason([mode, ...args], { say, db })).toBe(1)
  }
  expect(db).not.toHaveBeenCalled()
  expect(say).toHaveBeenCalledTimes(3)
  expect(JSON.stringify(say.mock.calls)).not.toMatch(/hidden-value|pond-room|Playerone|bytes|\d{7}|19:42/)
})

test('a missing or unclear mode cannot send', () => {
  const { db } = fakeDb()
  for (const options of [[], ['--send', '--dry-run'], ['--send', '--local'], ['--bucket', 'made-up', '--send']]) {
    expect(pushSeason(['--from', from, ...options], { db, say: vi.fn() })).toBe(1)
  }
  expect(pushSeason(['--send'], { db, say: vi.fn() })).toBe(1)
  expect(db).not.toHaveBeenCalled()
})

test('match files need the list of names, and never go into the database on this computer', () => {
  asMatchFiles()
  const { db } = fakeDb()
  const say = vi.fn()
  const list = join(root, 'names.txt')
  writeFileSync(list, 'Madeup Playerone\n')
  expect(pushSeason(['--from', from, '--send'], { db, say })).toBe(1)
  expect(pushSeason(['--from', from, '--names', list, '--local'], { db, say })).toBe(1)
  expect(db).not.toHaveBeenCalled()
  expect(pushSeason(['--from', from, '--names', list, '--send'], { db, say })).toBe(0)
})

test('a match result from the future is refused here, before a judge could meet it', () => {
  asMatchFiles()
  const samePerson = { agreements: 3, pairs: 4, people: 2, rounds: 8, from: '2020-02-01', to: '2020-02-03', countedBy: 'Made-up count' }
  const dated = (to: string) => change('season/habits.json', data => ({ ...data, tests: { madeUp: false, samePerson: { ...samePerson, to } } }))
  dated('2020-02-03')
  expect(checkedSeason(from, 'v1').madeUp).toBe(false)
  dated('2999-02-03')
  expect(() => checkedSeason(from, 'v1')).toThrow('A test result has a date after today.')
})

test.each(['judge', 'room-one', 'saved-one'])('a version folder called %s is refused, because the server uses that address itself', version => {
  expect(() => checkedSeason('content/made-up', version)).toThrow('The site uses this one itself')
})

test.each(['Paper_Boats-v2', 'paper-boats', 'v_Paper_Boats', 'series_' + String(2_700_001)])('a version folder called %s is refused, because its name becomes the public address', version => {
  const { db } = fakeDb()
  const say = vi.fn()
  const list = join(root, 'names.txt')
  writeFileSync(list, 'Paper Boats\n')
  const send = (folder: string) => pushSeason(['--from', folder, '--names', list, '--send'], { db, say })
  expect(send(from)).toBe(0)
  db.mockClear()
  cpSync(from, join(root, version), { recursive: true })
  expect(send(join(root, version))).toBe(1)
  expect(db).not.toHaveBeenCalled()
  expect(say).toHaveBeenLastCalledWith('Choose a neutral version name.')
})

test('an upload that breaks, arrives short or reuses a name leaves the version in use alone', () => {
  const say = vi.fn()
  const args = ['--from', from, '--send']
  const breaks = fakeDb()
  breaks.settings.set('MATCH_VERSION', 'before')
  breaks.db.mockImplementationOnce(() => [{ n: 0 }]).mockImplementationOnce(() => { throw Error('private') })
  expect(pushSeason(args, { db: breaks.db, say })).toBe(1)
  const short = fakeDb()
  short.settings.set('MATCH_VERSION', 'before')
  const real = short.db.getMockImplementation()!
  short.db.mockImplementation((sql, place) => real(sql.replace(/^INSERT INTO match_files .*\n/m, ''), place))
  expect(pushSeason(args, { db: short.db, say })).toBe(1)
  expect([...short.ready]).toEqual([['input', 0]])
  const used = fakeDb()
  expect(pushSeason(args, { db: used.db, say })).toBe(0)
  used.settings.set('MATCH_VERSION', 'before')
  expect(pushSeason(args, { db: used.db, say })).toBe(1)
  expect(used.sent).toHaveLength(2)
  for (const { settings } of [breaks, short, used]) expect(settings.get('MATCH_VERSION')).toBe('before')
  expect(JSON.stringify(say.mock.calls)).not.toContain('private')
})

/** A real database with our own tables. `between` runs before every single statement, because a file of SQL is not one step on the live database. */
function realDb(between: (step: number) => string | void = () => undefined) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const sqlite = new DatabaseSync(':memory:')
  for (const file of readdirSync('server/migrations').sort()) sqlite.exec(readFileSync(join('server/migrations', file), 'utf8'))
  let step = 0
  const rows = (sql: string) => sqlite.prepare(sql).all() as Record<string, unknown>[]
  const db: Database = (sql) => {
    let last: Record<string, unknown>[] = []
    for (const one of sql.split(/;\n|;$/).filter(Boolean)) {
      const first = between(step++)
      if (first) sqlite.exec(first)
      last = rows(one)
    }
    return last
  }
  return { db, rows, exec: (sql: string) => { sqlite.exec(sql) }, steps: () => step }
}

test('delete-everything at any moment of an upload leaves no match file and no version in use', () => {
  const args = ['--from', from, '--rooms', MADE_ROOMS, '--send']
  const whole = realDb()
  expect(pushSeason(args, { db: whole.db, say: vi.fn() })).toBe(0)
  expect(whole.rows('SELECT count(DISTINCT name) AS n FROM match_files')).toEqual([{ n: 10 }])
  expect(whole.rows("SELECT ready FROM match_versions WHERE version = 'input'")).toEqual([{ ready: 1 }])
  expect(whole.steps()).toBeGreaterThan(10)
  // Step 0 only asks if the name is free, and step 1 writes the first row. A delete before that comes before the upload.
  const wrong: string[] = []
  for (let at = 2; at <= whole.steps(); at++) {
    const { db, rows, exec } = realDb(step => step === at ? DELETE : undefined)
    const say = vi.fn()
    const code = pushSeason(args, { db, say })
    if (at === whole.steps()) exec(DELETE)
    const files = rows('SELECT count(*) AS n FROM match_files')[0]!.n
    const ready = rows('SELECT count(*) AS n FROM match_versions WHERE ready = 1')[0]!.n
    const used = rows("SELECT count(*) AS n FROM settings WHERE name = 'MATCH_VERSION'")[0]!.n
    if (files || ready || used || (code === 0 && at < whole.steps())) wrong.push(`at ${at} of ${whole.steps()}: ${files} parts left, ready ${ready}, in use ${used}, said ${code}`)
  }
  expect(wrong).toEqual([])
})

test('a line of an upload between any two lines of delete-everything leaves nothing either', () => {
  const lines = DELETE.split('\n')
  const wrong: string[] = []
  for (let cut = 1; cut < 4; cut++) for (let at = 2; at <= 20; at++) {
    const { db, rows, exec } = realDb(step => step === at ? lines.slice(0, cut).join('\n') : step === at + 1 ? lines.slice(cut).join('\n') : undefined)
    pushSeason(['--from', from, '--rooms', MADE_ROOMS, '--send'], { db, say: vi.fn() })
    if (at === 20) exec(lines.slice(cut).join('\n'))
    const left = rows('SELECT (SELECT count(*) FROM match_files) AS files, (SELECT count(*) FROM match_versions WHERE ready = 1) AS ready')[0]
    if (left!.files || left!.ready) wrong.push(`cut ${cut} at ${at}: ${JSON.stringify(left)}`)
  }
  expect(wrong).toEqual([])
}, 60_000)

/** Every place in a file where a point can stand, with one point of each. Numbers and ids in the path become a star. */
function pointsIn(value: unknown, path: string[] = [], found = new Map<string, string[]>()) {
  if (value && typeof value === 'object') {
    if (typeof (value as Any).x === 'number') {
      const kind = path.map(k => /^\d+$|-/.test(k) ? '*' : k).join('.')
      if (!found.has(kind)) found.set(kind, path)
    }
    for (const [key, child] of Object.entries(value)) pointsIn(child, [...path, key], found)
  }
  return found
}
test('every kind of point in an upload is held against the size of its own map', () => {
  const rooms = join(root, 'rooms.json')
  copyFileSync(MADE_ROOMS, rooms)
  const files = [...names.map(name => join(from, name)), rooms]
  const sent = vi.fn()
  const push = () => {
    const { db } = fakeDb() // a new one each time, because a name can be used only once
    const code = pushSeason(['--from', from, '--rooms', rooms, '--send'], { db, say: vi.fn() })
    if (db.mock.calls.length) sent()
    return code
  }
  const missed: string[] = []
  const kinds: string[] = []
  for (const file of files) {
    const good = readFileSync(file, 'utf8')
    // Pondside is 76 by 52, the other two are 120 by 90. All of these numbers are under 1000.
    const pond = /(world|places|scenes|input.habits|rooms)\.json$/.test(file)
    for (const [kind, path] of pointsIn(JSON.parse(good))) for (const [axis, far] of [['x', pond ? 77 : 121], ['y', pond ? 53 : 91]] as const) {
      const data = JSON.parse(good) as Any
      const point = path.reduce<unknown>((v, key) => (v as Any)[key], data) as Any
      point[axis] = far
      writeFileSync(file, JSON.stringify(data))
      const name = file.slice(root.length + 1) + ' ' + kind + ' ' + axis
      kinds.push(name)
      if (push() !== 1) missed.push(name)
    }
    writeFileSync(file, good)
  }
  expect(missed).toEqual([])
  expect(sent).not.toHaveBeenCalled()
  for (const kind of ['players', 'spot', 'places', 'walls', 'routeFrom', 'cells', 'starts']) expect(kinds.join(), kind).toContain(kind)
  expect(push()).toBe(0)
}, 60_000)
test('a point is held against its own map, not the largest one, and a round on a map nobody sent is refused', () => {
  const say = vi.fn()
  const db = vi.fn<Database>(() => [{ n: 0 }])
  const push = () => pushSeason(['--from', from, '--rooms', join(root, 'rooms.json'), '--send'], { db, say })
  badRooms(f => { f.scenes[0]!.scene.players[0]!.x = 77; return f }) // Pondside is 76 wide
  expect(push()).toBe(1)
  badRooms(f => JSON.parse(JSON.stringify(f).replaceAll('"map":"Pondside"', '"map":"hidden-value"')) as unknown)
  expect(push()).toBe(1)
  expect(db).not.toHaveBeenCalled()
  expect(JSON.stringify(say.mock.calls)).not.toContain('hidden-value')
})

const clipName = 'season/clips.json'

test('packs and uploads a tenth file with an index and no walks in the first download', () => {
  writeFileSync(join(from, clipName), JSON.stringify(movie()))
  const result = pack()
  expect(result.stdout, result.stderr).toBe('Packed 10 files.\n')
  const index = JSON.parse(readFileSync(join(to, 'season/habits.json'), 'utf8')).clipIndex
  expect(index.after).toEqual(Object.keys(movie().after!))
  expect(JSON.stringify(index)).not.toContain('players')
  const { db, files } = fakeDb()
  expect(pushSeason(['--from', to, '--send'], { db, say: vi.fn() })).toBe(0)
  expect(JSON.parse(files.get('v1 solo/season/clips')!.join(''))).toEqual(movie())
  rmSync(join(to, clipName))
  expect(() => checkedSeason(to, 'v1')).toThrow(/clips/)
})

test('a listed round keeps its clip when the opponent name is hidden', () => {
  change('season/habits.json', doc => {
    for (const h of (doc as Documents['season']).habits) for (const b of h.boxes) b.opponent = null
    return doc
  })
  writeFileSync(join(from, clipName), JSON.stringify(movie()))
  const result = pack()
  expect(result.status, result.stderr).toBe(0)
  expect(() => checkedSeason(to, 'v1')).not.toThrow()
  const film = movie()
  const id = Object.keys(film.clips)[0]!
  film.clips[id] = { M999: Object.values(film.clips[id]!)[0]! }
  writeFileSync(join(from, clipName), JSON.stringify(film))
  expect(() => checkedSeason(from, 'v1')).toThrow(/clips/)
})

test('packs the clip clock and checks it against the index', () => {
  const film = movie()
  const pairs = Object.values(film.clips).map(matches => Object.values(matches).flatMap(rounds => Object.values(rounds)))
  for (const [i, useAt] of [null, 0, 1.3, 2].entries())
    for (const row of pairs[i]!) row.useAt = useAt
  writeFileSync(join(from, clipName), JSON.stringify(film))
  const result = pack()
  expect(result.status, result.stderr).toBe(0)
  expect(() => checkedSeason(to, 'v1')).not.toThrow()
  for (const row of pairs[3]!) delete row.useAt
  writeFileSync(join(to, clipName), JSON.stringify(film))
  expect(() => checkedSeason(to, 'v1')).not.toThrow()
  for (const row of pairs[0]!) row.useAt = 2
  writeFileSync(join(to, clipName), JSON.stringify(film))
  expect(() => checkedSeason(to, 'v1')).toThrow(/clips/)
  pairs[0]![0]!.useAt = null
  writeFileSync(join(from, clipName), JSON.stringify(film))
  expect(() => checkedSeason(from, 'v1')).toThrow(/clips/)
})

test('a bad clip stops the upload before the first write', () => {
  const path = join(from, clipName)
  const film = movie()
  const id = Object.keys(film.clips)[0]!
  const matches = film.clips[id]!
  const label = Object.keys(matches)[0]!
  const rounds = matches[label]!
  const number = Number(Object.keys(rounds)[0])
  const row = rounds[number]!
  const { db } = fakeDb()
  const say = vi.fn()
  const refuse = (body: string) => {
    writeFileSync(path, body)
    expect(pushSeason(['--from', from, '--send'], { db, say })).toBe(1)
    expect(say.mock.calls.at(-1)![0]).toMatch(/season\/clips\.json/)
    expect(db).not.toHaveBeenCalled()
  }
  const file = (change: object, h = id, m = label, n = number) =>
    JSON.stringify({ madeUp: true, clips: { [h]: { [m]: { [n]: { ...row, ...change } } } } })
  refuse(file({ date: '2000-01-01T19:42:11Z' }))
  refuse(file({ players: row.players.map((p, i) => i < 5 ? p : { ...p, track: [[3, 1, 1]] }) }))
  refuse(file({}, 'unknown'))
  refuse(file({}, id, 'M999'))
  refuse(file({}, id, label, 999))
  for (const useAt of [-0.1, 1.23, 2.1, '1']) refuse(file({ useAt }))
  refuse(JSON.stringify(film) + ' '.repeat(2_000_001))
  for (const change of [{ hit: !row.hit }, { date: '2030-01-01' }, { map: 'missing' }, { stood: { x: 0, y: 0 } },
    { extra: 1 }, { players: row.players.slice(0, 5) }]) refuse(file(change))
  const [first, ...others] = row.players
  for (const change of [{ agent: 'unknown' }, { name: 'private' }, { side: 'other' }, others[0],
    ...[[[11, 1, 1]], [[0, 1.1, 1]], [[0, 121, 1]], [[0.01, 1, 1]], [[2, 1, 1], [1, 1, 1]]].map(track => ({ track }))])
    refuse(file({ players: [{ ...first, ...change }, ...others] }))
})

test('the upload checks the same private list inside a clip, including escapes', () => {
  const film = movie()
  const id = Object.keys(film.clips)[0]!
  const side = soloFiles(false).season.habits.find(h => h.id === id)!.side
  const row = Object.values(Object.values(film.clips[id]!)[0]!)[0]!
  row.players.find(p => p.side !== side)!.agent = 'veto'
  writeFileSync(join(from, clipName), JSON.stringify(film).replace('veto', 'v\\u0065to'))
  const { db } = fakeDb()
  const say = vi.fn()
  const list = vi.spyOn(scan, 'privateNames').mockReturnValue(['veto'])
  try {
    expect(pushSeason(['--from', from, '--names', 'made-up', '--send'], { db, say })).toBe(1)
    expect(say.mock.calls).toEqual([['Check season/clips.json for private data.']])
    expect(db).not.toHaveBeenCalled()
  } finally { list.mockRestore() }
})
